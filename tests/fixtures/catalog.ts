// Test-only catalogue returned by the loopback storefront fixture server.
import { sizeOptions, type Category, type ModelKind, type Product } from "../../src/data/products.ts";

const productNames: Record<string, string> = {
  "Everyday Overshirt": "قميص يومي واسع", "Gingham Day Dress": "فستان مربعات يومي", "Sunday Cotton Dress": "فستان قطني ليوم الأحد", "Happy Days Tee": "قميص أيام سعيدة",
  "Adventure Overalls": "أوفرول المغامرات", "Fleece Bear Overall": "أوفرول الدب الناعم", "Little Safari Romper": "رومبر السفاري الصغير",
  "Knit Hooded Cardigan": "كارديغان محبوك بغطاء رأس", "Teddy Bear Sweater Set": "طقم كنزة الدب", "Cloud Puffer Overall": "أوفرول شتوي مبطّن",
  "Little Cloud Booties": "حذاء السحابة الصغير", "Bunny’s First Cuddles": "أرنب العناق الأول", "The Sunday Maternity Dress": "فستان أمومة ليوم الأحد",
  "Blueberry Snuggle Suit": "بدلة التوت الأزرق الناعمة", "Little Explorer Playsuit": "بدلة المستكشف الصغير",
  "Rosebud Knit Cardigan": "كارديغان الورد المحبوك", "Sweet Dreams Romper": "رومبر أحلام سعيدة",
  "Blush Teddy Cardigan": "كارديغان الدب الوردي", "Little Cub Lounge Set": "طقم الدب الصغير المريح",
  "Everyday Safari Sleepsuit": "بدلة نوم سفاري اليومية", "First Steps Knit Booties": "حذاء الخطوات الأولى المحبوك",
  "Cozy Toes Gift Set": "طقم هدية القدمين الدافئتين", "Tiny Treasures Booties": "حذاء الكنوز الصغيرة",
  "Bedtime Bunny": "أرنب وقت النوم", "Little Friend Plush Bunny": "أرنب الصديق الصغير",
  "Golden Bath Duck": "بطة الحمام الذهبية", "Soft Embrace Nursing Dress": "فستان رضاعة ناعم",
  "Bloom Maternity Wrap": "فستان أمومة ملفوف", "Easy Days Maternity Dress": "فستان أمومة مريح",
  "Winter Bear Snowsuit": "بدلة الدب الشتوية", "Peach Blossom Cardigan": "كارديغان زهر الخوخ",
  "Oatmeal Teddy Set": "طقم الدب بلون الشوفان", "Hug Me Bunny Gift": "هدية الأرنب عانقني",
  "Like New Bear Playsuit": "بدلة الدب شبه الجديدة", "Like New Blush Cardigan": "كارديغان وردي شبه جديد",
  "Like New Cozy Gift Set": "طقم هدية دافئ شبه جديد",
};

const descriptions: Record<string, string> = {
  "A little companion for big imaginations. Thoughtfully chosen for playtime, quiet moments, and the sweetest gifting.": "رفيق صغير لخيال كبير. مختار بعناية لوقت اللعب والهدوء والهدايا الجميلة.",
  "A little room to grow, a lot of room to feel good. A relaxed silhouette with easy, everyday comfort through every chapter.": "مساحة للنمو وراحة لكل يوم. تصميم مريح يرافقك خلال مراحل الأمومة.",
  "Made for sleepy cuddles and everyday adventures. Soft to the touch, easy to wear, and full of the little details you’ll love.": "مناسب للعناق والمغامرات اليومية. ناعم الملمس وسهل الارتداء، مع تفاصيل ستحبّونها.",
};

const baby = [...sizeOptions];
const maternitySizes = ["S", "M", "L", "XL", "XXL"];
const rows: [string, number, Category, number, ModelKind, string[], number?][] =
  [
    ["Everyday Overshirt", 28, "Boys", 8, "set", ["Blue", "Sage", "Cream"]],
    ["Gingham Day Dress", 32, "Girls", 9, "dress", ["Pink", "Cream"]],
    ["Happy Days Tee", 18, "Unisex", 10, "set", ["Cream", "Blue", "Sage"]],
    ["Adventure Overalls", 36, "Unisex", 11, "romper", ["Blue", "Pink"]],
    ["Fleece Bear Overall", 34.9, "Boys", 0, "romper", ["Blue", "Cream"]],
    ["Little Safari Romper", 29.9, "Unisex", 1, "romper", ["Cream", "Blue"]],
    ["Knit Hooded Cardigan", 39.9, "Girls", 2, "cardigan", ["Pink", "Cream"]],
    ["Teddy Bear Sweater Set", 32.9, "Unisex", 3, "set", ["Cream", "Sage"]],
    [
      "Cloud Puffer Overall",
      49.9,
      "Boys",
      4,
      "romper",
      ["Blue", "Cream"],
      64.9,
    ],
    [
      "Little Cloud Booties",
      18.9,
      "Accessories",
      5,
      "boots",
      ["Cream", "Pink"],
    ],
    ["Bunny’s First Cuddles", 24.9, "Toys", 6, "bunny", ["Cream"]],
    [
      "The Sunday Maternity Dress",
      59.9,
      "Maternity",
      7,
      "dress",
      ["Pink", "Sage"],
    ],
    ["Blueberry Snuggle Suit", 36.9, "Boys", 0, "romper", ["Blue"]],
    ["Little Explorer Playsuit", 27.9, "Boys", 1, "romper", ["Cream", "Blue"]],
    ["Rosebud Knit Cardigan", 37.9, "Girls", 2, "cardigan", ["Pink"]],
    ["Sweet Dreams Romper", 28.9, "Girls", 1, "romper", ["Cream", "Pink"]],
    [
      "Blush Teddy Cardigan",
      42.9,
      "Girls",
      2,
      "cardigan",
      ["Pink", "Cream"],
      52.9,
    ],
    ["Little Cub Lounge Set", 35.9, "Unisex", 3, "set", ["Cream", "Sage"]],
    ["Everyday Safari Sleepsuit", 26.9, "Unisex", 1, "romper", ["Cream"]],
    [
      "First Steps Knit Booties",
      19.9,
      "Accessories",
      5,
      "boots",
      ["Cream", "Blue"],
    ],
    [
      "Cozy Toes Gift Set",
      22.9,
      "Accessories",
      5,
      "boots",
      ["Cream", "Pink"],
      28.9,
    ],
    ["Tiny Treasures Booties", 16.9, "Accessories", 5, "boots", ["Cream"]],
    ["Bedtime Bunny", 28.9, "Toys", 6, "bunny", ["Cream"]],
    ["Little Friend Plush Bunny", 21.9, "Toys", 6, "bunny", ["Cream"]],
    ["Golden Bath Duck", 12.9, "Toys", 6, "duck", ["Gold"]],
    [
      "Soft Embrace Nursing Dress",
      54.9,
      "Maternity",
      7,
      "dress",
      ["Pink", "Cream"],
    ],
    [
      "Bloom Maternity Wrap",
      64.9,
      "Maternity",
      7,
      "dress",
      ["Pink", "Sage"],
      79.9,
    ],
    ["Easy Days Maternity Dress", 49.9, "Maternity", 7, "dress", ["Pink"]],
    ["Winter Bear Snowsuit", 54.9, "Boys", 4, "romper", ["Blue"]],
    ["Peach Blossom Cardigan", 34.9, "Girls", 2, "cardigan", ["Pink", "Cream"]],
    ["Oatmeal Teddy Set", 31.9, "Unisex", 3, "set", ["Cream"]],
    ["Hug Me Bunny Gift", 32.9, "Toys", 6, "bunny", ["Cream"], 39.9],
    ["Like New Bear Playsuit", 18.9, "Outlet", 0, "romper", ["Blue"]],
    ["Like New Blush Cardigan", 21.9, "Outlet", 2, "cardigan", ["Pink"]],
    ["Like New Cozy Gift Set", 16.9, "Outlet", 3, "set", ["Cream"]],
  ];
export const products: Product[] = rows.map<Product>((r, i) => ({
  id: r[0]
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replaceAll(" ", "-"),
  name: r[0],
  price: r[1],
  category: r[2],
  gender: r[2] === "Boys" || r[2] === "Girls" || r[2] === "Unisex"
    ? r[2]
    : r[2] === "Outlet"
      ? i === 32 ? "Boys" : i === 33 ? "Girls" : "Unisex"
      : null,
  condition: r[2] === "Outlet" ? "like-new" : "new",
  productType: r[2] === "Maternity" ? "maternity" : r[2] === "Toys" ? "toys" : r[4] === "boots" ? "shoes" : r[4],
  image: r[3],
  model: r[4],
  colors: r[5],
  originalPrice: r[6],
  sizes: r[2] === "Maternity" ? maternitySizes : r[2] === "Toys" || r[4] === "boots" ? [] : baby,
  isNew: i === 0 || i === 2 || (i >= 4 && i < 8),
  description:
    r[2] === "Toys"
      ? "A little companion for big imaginations. Thoughtfully chosen for playtime, quiet moments, and the sweetest gifting."
      : r[2] === "Maternity"
        ? "A little room to grow, a lot of room to feel good. A relaxed silhouette with easy, everyday comfort through every chapter."
        : "Made for sleepy cuddles and everyday adventures. Soft to the touch, easy to wear, and full of the little details you’ll love.",
})).map((product) => ({
  ...product,
  nameAr: productNames[product.name],
  descriptionAr: descriptions[product.description],
}));
