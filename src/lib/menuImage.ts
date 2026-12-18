const PHOTO_RULES: { match: RegExp; src: string }[] = [
  { match: /matcha|green tea|teh hijau/i, src: '/images/menu/matcha-latte.jpg' },
  { match: /caramel|karamel|macchiato/i, src: '/images/menu/caramel-latte.jpg' },
  { match: /americano|long black|black|tubruk|v60|manual/i, src: '/images/menu/americano.jpg' },
  { match: /aren|palm|gula/i, src: '/images/menu/kopi-susu-aren.jpg' },
  { match: /cappuccino|flat white|hot|panas/i, src: '/images/menu/cappuccino.jpg' },
  { match: /kopi susu|latte|creamy|susu/i, src: '/images/menu/kopi-susu-aren.jpg' },
];

/**
 * Menus saved without a photo still get a real product shot picked by name,
 * so the POS grid never shows an empty tile during demos.
 */
export function resolveMenuImage(name: string, imageUrl?: string | null): string | null {
  if (imageUrl && imageUrl.trim()) return imageUrl;
  const rule = PHOTO_RULES.find((r) => r.match.test(name));
  return rule ? rule.src : null;
}
