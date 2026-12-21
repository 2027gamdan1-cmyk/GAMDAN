/**
 * بصمة مختصرة لكشف تعديل كميات الجرد دون تخصيص ميغابايتات من JSON.
 * الصيغة: `العدد:معرّف=الكمية;...` (تُميز أيضاً التفريغ الصريح `null`).
 */
import { firstFilled, toText } from './valueCoercion';

export function computeItemsSignature(items: ReadonlyArray<Record<string, unknown>>): string {
  let signature = `${String(items.length)}:`;

  items.forEach((item, index) => {
    const productId = firstFilled(toText(item.product_id), toText(item.id), String(index));
    const counted = item.counted_quantity;
    if (counted === undefined || counted === null || counted === '') return;
    signature += `${productId}=${toText(counted)};`;
  });

  return signature;
}
