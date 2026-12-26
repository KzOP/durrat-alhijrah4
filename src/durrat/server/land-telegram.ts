import {
  areaText,
  escapeHtml,
  firstTextField,
  formatNumericText,
  isHttpsUrl,
  limitText,
  normalizeChatId,
  numberField,
  parseBody,
  stringField,
  listingImageUrls,
  type FirestoreValue,
} from '@/durrat/server/telegram-notify';

type FirestoreDocument = {
  fields?: Record<string, FirestoreValue>;
};

const FIREBASE_PROJECT_ID = 'durratalhijarh';

function isLandListing(propertyType: string) {
  const normalized = propertyType.trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');
  return /(?:ارض|اراضي|land)/i.test(normalized);
}

export function buildLandMessage(fields: Record<string, FirestoreValue>, propertyId: string, appUrl: string) {
  const rawType = stringField(fields, 'property_type');
  const landType = /تجاري/.test(rawType) ? 'تجارية' : 'سكنية';
  const isRent = stringField(fields, 'listing_type').trim().toLowerCase() === 'rent';
  const price = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(numberField(fields, 'price'));
  const city = escapeHtml(limitText(firstTextField(fields, ['city']), 60));
  const district = escapeHtml(limitText(firstTextField(fields, ['district']), 60));
  const latitude = numberField(fields, 'latitude');
  const longitude = numberField(fields, 'longitude');
  const hasCoords = latitude !== 0 || longitude !== 0;
  const mapsLink = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
    : '';
  const listingLink = `${appUrl}/?property=${encodeURIComponent(propertyId)}`;
  return [
    `أرض ${isRent ? 'للإيجار' : 'للبيع'}`,
    `رقم الإعلان: ${formatNumericText(firstTextField(fields, ['serial_number']) || '0')}`,
    `نوع الأرض: ${landType}`,
    `الموقع: ${[city, district].filter(Boolean).join(' - ') || 'غير محدد'}`,
    ...(areaText(fields) ? [`المساحة: ${areaText(fields)}`] : []),
    `المطلوب: ${price} ر.س`,
    ...(mapsLink ? [`<a href="${mapsLink}">الموقع على خرائط قوقل</a>`] : []),
    `<a href="${escapeHtml(listingLink)}">معاينة العقار على الموقع</a>`,
  ].join('\n');
}

async function telegramPost(
  botToken: string,
  method: 'sendPhoto' | 'sendMessage',
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({})) as { ok?: boolean; description?: string };
    if (response.ok && result.ok === true) return { ok: true };
    return { ok: false, error: `${method}: ${result.description || `HTTP ${response.status}`}` };
  } catch (err) {
    return { ok: false, error: `${method}: ${String(err)}` };
  }
}

export async function handleLandTelegramNotify(request: Request): Promise<Response> {
  const json = (data: unknown, status = 200) => Response.json(data, { status });
  const authHeader = request.headers.get('authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401);
  const body = parseBody(await request.text());
  const propertyId = body?.propertyId;
  if (typeof propertyId !== 'string' || !propertyId || propertyId.length > 128) {
    return json({ error: 'Invalid property ID' }, 400);
  }
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatIdRaw = (process.env.TELEGRAM_LANDS_CHANNEL_ID || '').trim();
  if (!botToken || !chatIdRaw) return json({ error: 'Telegram lands channel is not configured' }, 503);
  const projectId = process.env.FIREBASE_PROJECT_ID || FIREBASE_PROJECT_ID;
  try {
    const firestoreBase = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
    const propertyResponse = await fetch(`${firestoreBase}/properties/${encodeURIComponent(propertyId)}`, {
      headers: { Authorization: authHeader },
    });
    if (propertyResponse.status === 401 || propertyResponse.status === 403) return json({ error: 'Unauthorized' }, 401);
    if (!propertyResponse.ok) return json({ error: 'Property not found' }, 404);
    const fields = ((await propertyResponse.json()) as FirestoreDocument).fields ?? {};
    if (!isLandListing(stringField(fields, 'property_type'))) return json({ error: 'Not a land listing' }, 400);

    const appUrl = new URL(request.url).origin;
    const message = buildLandMessage(fields, propertyId, appUrl);
    const chatId = normalizeChatId(chatIdRaw);
    const mainImage = listingImageUrls(fields).find((url) => isHttpsUrl(url)) ?? '';

    const errors: string[] = [];
    let sent = false;
    if (mainImage) {
      const photo = await telegramPost(botToken, 'sendPhoto', {
        chat_id: chatId,
        photo: mainImage,
        caption: message,
        parse_mode: 'HTML',
      });
      if (photo.ok) sent = true;
      else if (photo.error) errors.push(photo.error);
    }
    if (!sent) {
      const text = await telegramPost(botToken, 'sendMessage', {
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
      if (text.ok) sent = true;
      else if (text.error) errors.push(text.error);
    }
    if (!sent) return json({ error: 'Telegram rejected the message', channel: 'lands', details: errors }, 502);
    return json({ sent: true, channel: 'lands' });
  } catch (err) {
    return json({ error: 'Notification service unavailable', details: String(err) }, 502);
  }
}
