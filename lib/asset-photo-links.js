const LOCAL_PHOTO_URL = /^\/api\/assets\/[1-9]\d{0,18}\/photos\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i;

export function shouldMakePrimaryPhoto(requestedPrimary, hasPrimaryPhoto) {
  return requestedPrimary || !hasPrimaryPhoto;
}

export function isViewableAssetDocumentUrl(value) {
  return typeof value === "string" && (
    value.startsWith("https://") || LOCAL_PHOTO_URL.test(value)
  );
}

// ขนาดด้านยาวสูงสุดของรูปที่ endpoint photo-preview ส่งกลับ: small = รูปย่อในตาราง, large = รูปใหญ่หน้า detail
export function photoPreviewSize(value) {
  return value === "large" ? 1600 : 384;
}

// รูปหลักขึ้นก่อน แล้วตามด้วยรูปรองตามลำดับอัปโหลด (เก่า → ใหม่)
export function orderAssetPhotos(photos) {
  return [...photos].sort((a, b) =>
    Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) || Number(a.id) - Number(b.id));
}
