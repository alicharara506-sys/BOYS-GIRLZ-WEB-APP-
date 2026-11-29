import { useLocation, useNavigate } from "react-router";
import { localizeTo } from "../config/locale-url";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Language = "en" | "ar";

const arabic: Record<string, string> = {
  "This promotion would increase your total because delivery becomes payable. Remove the code or add items to keep free delivery.": "سيزيد هذا الخصم مجموع طلبك لأن رسوم التوصيل ستُضاف. احذف الرمز أو أضف منتجات للحفاظ على التوصيل المجاني.",
  "This selection is no longer available. Please choose another size or color.": "هذا الخيار لم يعد متوفراً. يرجى اختيار مقاس أو لون آخر.",
  "View all matching results": "عرض كل النتائج المطابقة",
  "Payment method": "طريقة الدفع", "Whish": "ويش", "Whish — awaiting verification": "ويش — بانتظار التحقّق",
  "Place Whish order": "تأكيد طلب ويش", "Order": "الطلب",
  "is awaiting Whish payment verification. The shop will confirm the transfer.": "بانتظار التحقّق من دفعة ويش. سيؤكّد المتجر التحويل.",
  "Review your confirmed total before placing a Cash on Delivery or Whish order.": "راجع المجموع المؤكّد قبل تقديم طلب الدفع عند الاستلام أو عبر ويش.",
  "Whish transfer · The shop verifies payment before confirming your order": "تحويل ويش · يتحقّق المتجر من الدفع قبل تأكيد طلبك",
  "This quote includes your promo code and delivery. Availability is checked again when you confirm.": "يشمل هذا السعر رمز الخصم والتوصيل. نتحقّق مجدداً من التوفّر عند التأكيد.",
  "Your order total changed. Please review the updated quote and confirm again.": "تغيّر مجموع طلبك. يرجى مراجعة السعر المحدّث وتأكيده مجدداً.",
  "Checking your previous order…": "جارٍ التحقّق من طلبك السابق…",
  "Retry previous order": "أعد التحقّق من الطلب السابق",
  "This order request could not be verified.": "تعذّر التحقّق من طلب الشراء. يرجى إعادة المحاولة.",
  "Please check your order and delivery details.": "يرجى التحقّق من بيانات الطلب والتوصيل.",
  "The submitted request is too large.": "الطلب المرسل كبير جداً. يرجى تقليل حجم البيانات والمحاولة مجدداً.",
  "The submitted request is too large or has an invalid length.": "حجم الطلب المرسل كبير جداً أو غير صالح. يرجى المحاولة مجدداً.",
  "The submitted JSON could not be read.": "تعذّر قراءة بيانات الطلب. يرجى المحاولة مجدداً.",
  "The submitted form could not be read.": "تعذّر قراءة بيانات النموذج. يرجى المحاولة مجدداً.",
  "This request key was already used for a different order.": "يتعذّر استخدام هذه المحاولة لطلب مختلف. يرجى التواصل مع المتجر.",
  "Too many checkout requests. Please try again later.": "طلبات كثيرة خلال وقت قصير. يرجى المحاولة لاحقاً.",
  "An item is no longer available in the selected size and color.": "أحد المنتجات لم يعد متوفراً بالمقاس واللون المختارين.",
  "One of these products is unavailable.": "أحد هذه المنتجات غير متوفر. يرجى مراجعة السلّة.",
  "The selected quantity is no longer available.": "الكمية المختارة لم تعد متوفرة. يرجى مراجعة السلّة.",
  "Please try again.": "يرجى المحاولة مجدداً.",
  "We couldn't complete your request. Please try again or contact the shop.": "تعذّر إكمال طلبك. يرجى المحاولة مجدداً أو التواصل مع المتجر.",
  "Estimated total": "المجموع التقديري", "Total to transfer with Whish": "المجموع للتحويل عبر ويش", "Discount": "الخصم",
  "Review order to confirm prices, discounts and delivery. Discounts may change delivery eligibility. No payment is collected online.": "راجع الطلب لتأكيد الأسعار والخصومات والتوصيل. قد تؤثّر الخصومات على أهلية التوصيل المجاني. لا يُحصّل أي مبلغ عبر الموقع.",
  "Home": "الرئيسية", "New In": "وصل حديثاً", "Boys": "أولاد", "Girls": "بنات", "Unisex": "للجميع",
  "Kids clothes, toys and maternity in Lebanon": "ملابس أطفال وألعاب وملابس أمومة في لبنان",
  "Wishlist": "المفضّلة", "Category": "الفئة", "Product": "المنتج", "Help": "المساعدة",
  "shipping": "التوصيل", "returns": "الإرجاع", "sizing": "المقاسات",
  "Accessories": "إكسسوارات", "Maternity": "ملابس الأمومة", "Toys": "ألعاب", "Sale": "تخفيضات", "Outlet": "أوتليت",
  "Shop": "المتجر", "Shop all": "تسوّق الكل", "More": "المزيد", "About us": "من نحن", "About Us": "من نحن", "Contact": "اتصل بنا",
  "Size Guide": "دليل المقاسات", "Help & FAQs": "المساعدة والأسئلة الشائعة", "Contact us": "تواصل معنا",
  "FREE delivery": "توصيل مجاني", "all over Lebanon on orders of {amount}+": "إلى جميع أنحاء لبنان للطلبات بقيمة {amount} وأكثر",
  "in Lebanon on $99+ orders": "في لبنان للطلبات فوق 99$", "Cash on Delivery available": "الدفع نقداً عند الاستلام متاح",
  "Explore a little": "تصفّح المتجر", "Find a little favorite": "ابحث عن منتج مفضّل", "Search products": "البحث عن المنتجات",
  "Search product name or category": "ابحث باسم المنتج أو الفئة", "Try ‘romper’ or ‘toys’": "جرّب البحث عن ملابس أو ألعاب",
  "Search all products": "ابحث في جميع المنتجات", "A few little favorites": "منتجات قد تعجبك",
  "No little matches yet. Try another word.": "لا توجد نتائج بعد. جرّب كلمة أخرى.",
  "Main navigation": "القائمة الرئيسية", "Mobile navigation": "قائمة الهاتف", "Footer navigation": "روابط التذييل",
  "Open navigation": "افتح القائمة", "Skip to content": "انتقل إلى المحتوى", "Chat with us": "تحدث معنا",
  "Chat with Boys & Girlz on WhatsApp": "تحدث مع بويز آند غيرلز عبر واتساب",
  "A children's shop in Lebanon": "متجر أطفال في لبنان", "Delivery all over Lebanon": "توصيل إلى جميع أنحاء لبنان",
  "Made for little moments": "صُنع للحظات الصغيرة", "The boys' corner": "ركن الأولاد", "The girls' corner": "ركن البنات",
  "The baby nursery": "ركن الرضّع", "The toy shelf": "ركن الألعاب", "Little clothes,": "ملابس صغيرة،",
  "for big smiles.": "لفرحة كبيرة.", "Ready, set,": "استعدّوا،",
  "play.": "لنلعب.", "Made to": "صُنعت",
  "shine.": "لتتألّق.", "Hello, little": "أهلاً يا",
  "one.": "صغيرنا.", "Small toys,": "ألعاب صغيرة،",
  "big smiles.": "وابتسامات كبيرة.",
  "A children's clothing shop in Lebanon, with little finds for every day.": "متجر ملابس أطفال في لبنان، يقدّم قطعاً جميلة لكل يوم.",
  "Everyday outfits and layers for little adventures.": "ملابس يومية مريحة لمغامرات الصغار.",
  "Sweet details and comfortable pieces for every day.": "تفاصيل لطيفة وقطع مريحة لكل يوم.",
  "Soft essentials for newborns and babies.": "أساسيات ناعمة لحديثي الولادة والرضّع.",
  "Playtime companions and thoughtful gifts.": "ألعاب مسلية وهدايا مختارة بعناية.",
  "Explore the shop": "تصفّح المتجر", "Shop Boys": "تسوّق للأولاد", "Shop Girls": "تسوّق للبنات",
  "Shop Unisex": "تسوّق للجميع", "Shop Toys": "تسوّق الألعاب", "Explore Boys & Girlz": "اكتشف بويز آند غيرلز",
  "Their next favorites": "مفضّلاتهم القادمة", "Filter featured products": "تصفية المنتجات المميزة",
  "All": "الكل", "Baby": "رضّع", "View all": "عرض الكل", "A little more to love": "المزيد من الأشياء الجميلة",
  "Lovely finds. Lighter prices.": "قطع جميلة بأسعار ألطف.",
  "Explore our Like New outlet favorites, carefully chosen for their next little chapter.": "اكتشف قطع الأوتليت شبه الجديدة، المختارة بعناية لقصص صغيرة جديدة.",
  "Shop the outlet": "تسوّق الأوتليت", "Brands": "العلامات التجارية", "Why shop with us": "لماذا تتسوّق معنا",
  "Soft on little skin": "لطيفة على بشرة الصغار", "Gentle, breathable fabrics": "أقمشة ناعمة تسمح بالتهوية",
  "Made for everyday play": "مناسبة للّعب اليومي", "Comfortable and durable": "مريحة ومتينة",
  "Easy size guide": "دليل مقاسات سهل", "Find the perfect fit": "اختر المقاس المناسب",
  "Brands you'll find here": "علامات تجارية تجدها لدينا", "Brands carried by Boys & Girlz": "العلامات التجارية المتوفرة لدى بويز آند غيرلز",
  "A little more you": "اختيارات تناسبك", "Reset": "إعادة ضبط", "Shop for": "تسوّق حسب الفئة",
  "Price range": "نطاق السعر", "Up to": "حتى", "Maximum price": "السعر الأقصى", "Size": "المقاس",
  "Filter by size": "تصفية حسب المقاس", "All sizes": "كل المقاسات", "Color": "اللون", "Clear": "مسح",
  "Little offers only": "العروض فقط", "Chosen with love.": "مختارة بمحبة.",
  "Soft little things for the moments that matter.": "قطع ناعمة للحظات التي تهمّكم.",
  "For muddy knees, sleepy cuddles, and every little adventure.": "لكل مغامرة صغيرة، ولحظات اللعب والعناق.",
  "Lovely little layers for their own kind of adventure.": "طبقات جميلة ومريحة لمغامراتهن الصغيرة.",
  "Timeless little favorites, made for every little one.": "قطع كلاسيكية جميلة تناسب كل طفل.",
  "The thoughtful little things that make it all complete.": "تفاصيل صغيرة تضفي اللمسة الأخيرة.",
  "A little comfort for your beautiful, growing story.": "راحة تناسب كل مرحلة من رحلة الأمومة.",
  "Little companions. Big imaginations. Endless play.": "رفاق صغار وخيال واسع ولعب بلا حدود.",
  "Like New finds: excellent pre-owned pieces, carefully selected and priced a little lighter.": "قطع شبه جديدة مستعملة بحالة ممتازة، مختارة بعناية وبأسعار مخفّضة.",
  "Discounted new items for little ones and growing families.": "منتجات جديدة بأسعار مخفّضة للصغار والعائلة.",
  "For mama": "للأم", "A little playtime": "وقت للّعب", "Like New little finds": "قطع شبه جديدة", "Little Boys": "الأولاد الصغار", "Little Girls": "البنات الصغيرات",
  "Lovely little offers.": "عروض جميلة للصغار.", "All the little things.": "كل ما يحتاجه الصغار.",
  "A little treat for them. A lovely price for you.": "فرحة لهم وسعر لطيف لك.",
  "Soft essentials, sweet details, and new favorites to fall for.": "أساسيات ناعمة وتفاصيل جميلة وقطع جديدة ستحبّونها.",
  "Outlet means Like New.": "الأوتليت يعني شبه جديد.",
  "These are pre-owned, second-hand items in excellent condition, offered at reduced prices so more little favorites can find a home.": "هذه قطع مستعملة بحالة ممتازة، نقدّمها بأسعار مخفّضة لتجد بيتاً جديداً.",
  "Product filters": "تصفية المنتجات", "Search the collection": "ابحث في المجموعة",
  "Find something lovely...": "ابحث عن شيء جميل...", "Clear search": "مسح البحث", "Sort products": "ترتيب المنتجات",
  "Featured": "المميزة", "Newest first": "الأحدث أولاً", "Price: low to high": "السعر: من الأقل إلى الأعلى",
  "Price: high to low": "السعر: من الأعلى إلى الأقل", "Filters": "الفلاتر",
  "No little matches just yet.": "لا توجد نتائج حالياً.", "Try a different size, color, or search.": "جرّب مقاساً أو لوناً أو عبارة بحث أخرى.",
  "Clear filters": "مسح الفلاتر", "Clear all": "مسح الكل", "Chat with us on WhatsApp": "تحدث معنا عبر واتساب", "Order on WhatsApp": "اطلب عبر واتساب", "Ask on WhatsApp": "اسأل عبر واتساب", "Tell us who you are and where to deliver. We'll write it all into the WhatsApp message.": "أخبرنا باسمك ومكان التوصيل، وسنكتب كل شيء في رسالة واتساب.", "Share my location": "شارك موقعي", "Location added": "تمت إضافة الموقع", "Finding you…": "جارٍ تحديد موقعك…", "We couldn't get your location. Please type your area below.": "تعذّر تحديد موقعك. يرجى كتابة منطقتك أدناه.", "or": "أو", "Type your area and street": "اكتب منطقتك والشارع", "Send on WhatsApp": "أرسل عبر واتساب", "Free delivery from {amount}": "توصيل مجاني ابتداءً من {amount}",  "Pay when it arrives": "ادفع عند الاستلام", "Ask us before ordering": "اسألنا قبل الطلب", "Delivery & returns details": "تفاصيل التوصيل والإرجاع", "cm": "سم", "up to 56": "حتى 56", "Approximate child height. Sizes can vary a little by brand.": "الطول التقريبي للطفل. قد تختلف المقاسات قليلاً حسب العلامة التجارية.", "All brands": "كل العلامات التجارية", "The brands we trust.": "العلامات التي نثق بها.", "Choose a brand to see everything we carry from it.": "اختر علامة تجارية لترى كل ما نوفّره منها.", "View products": "عرض المنتجات", "Show less": "عرض أقل", "Powered by": "بدعم من", "We're here to help": "نحن هنا لمساعدتك", "Not sure which size is right for them?": "لست متأكداً من المقاس المناسب لطفلك؟", "Send us a message. We'll reply with honest advice on sizes, availability and prices.": "راسلنا وسنرد عليك بنصيحة صادقة حول المقاسات والتوفّر والأسعار.", "Hello Boys & Girlz! I need help choosing a size.": "مرحباً بويز آند غيرلز! أحتاج مساعدة في اختيار المقاس.", "Close": "إغلاق", "Follow us": "تابعنا", "Delivery": "التوصيل", "Payment": "الدفع", "Returns": "الإرجاع", "Sizes": "المقاسات", "Still have a question?": "لديك سؤال آخر؟", "Search the questions": "ابحث في الأسئلة", "Find your favorites": "ابحث عن مفضّلاتك", "Show": "عرض",
  "favorites": "منتجات", "favorite": "منتج", "Kept close to your heart": "احتفظ بما تحب",
  "Your little wishlist.": "قائمة المفضّلة.", "Some things are too lovely to forget.": "بعض الأشياء جميلة لدرجة يصعب نسيانها.",
  "A little room for love.": "مكان للمفضّلات.", "Tap a heart on anything you love. We’ll keep it here.": "اضغط على القلب لأي منتج يعجبك وسنحتفظ به هنا.",
  "Find a favorite": "اكتشف منتجاً", "404 · A little detour": "404 · صفحة غير موجودة",
  "This little page wandered off.": "لم نعثر على هذه الصفحة.", "Let’s get you back to something lovely.": "لنعد إلى منتجاتنا الجميلة.",
  "Back home": "العودة للرئيسية", "A new little favorite": "منتج جديد قد تحبّه",
  "Save": "وفّر", "Select": "اختر", "Size guide": "دليل المقاسات",
  "Sizes coming soon": "المقاسات ستتوفر قريباً", "Add to bag": "أضف إلى السلة",
  "Ask or order on WhatsApp": "اسأل أو اطلب عبر واتساب", "Lebanon delivery · Free over $99": "توصيل داخل لبنان · مجاناً فوق 99$",
  "A little companion for big imaginations. Thoughtfully chosen for playtime, quiet moments, and the sweetest gifting.": "رفيق صغير لخيال كبير. مختار بعناية لوقت اللعب والهدوء والهدايا الجميلة.",
  "A little room to grow, a lot of room to feel good. A relaxed silhouette with easy, everyday comfort through every chapter.": "مساحة للنمو وراحة لكل يوم. تصميم مريح يرافقك خلال مراحل الأمومة.",
  "Made for sleepy cuddles and everyday adventures. Soft to the touch, easy to wear, and full of the little details you’ll love.": "مناسب للعناق والمغامرات اليومية. ناعم الملمس وسهل الارتداء، مع تفاصيل ستحبّونها.",
  "Chosen with love": "مختارة بمحبة", "All the little details": "كل التفاصيل الصغيرة",
  "For fabric composition, measurements and age guidance, please contact the shop before ordering.": "للاستفسار عن نوع القماش والقياسات والعمر المناسب، يُرجى التواصل مع المتجر قبل الطلب.",
  "A little care goes a long way": "العناية تطيل عمر القطعة",
  "Follow the care label on the item. Contact us if you need care information before ordering.": "اتبع تعليمات العناية الموجودة على القطعة. تواصل معنا إذا احتجت إلى معلومات إضافية قبل الطلب.",
  "Shipping & returns": "التوصيل والإرجاع", "shipping guide": "دليل التوصيل", "returns guide": "دليل الإرجاع",
  "A few more lovely things.": "قطع جميلة أخرى.", "Explore": "اكتشف", "A little guide to the right fit": "دليل اختيار المقاس المناسب",
  "Ask the shop for verified measurements before choosing a size.": "اسأل المتجر عن القياسات الدقيقة قبل اختيار المقاس.",
  "UK size": "المقاس البريطاني", "Height / fit": "الطول / الملاءمة", "See product details": "راجع تفاصيل المنتج",
  "Between sizes? Choose a little room to grow.": "بين مقاسين؟ اختر مقاساً يتيح مجالاً للنمو.",
  "LIKE NEW": "شبه جديد", "SALE": "تخفيض", "NEW": "جديد", "Close options": "إغلاق الخيارات", "Quick add": "إضافة سريعة",
  "Blue": "أزرق", "Pink": "وردي", "Cream": "كريمي", "Sage": "أخضر هادئ", "Gold": "ذهبي",
  "New Born": "حديث الولادة", "0–3 Months": "0–3 أشهر", "3–6 Months": "3–6 أشهر", "6–9 Months": "6–9 أشهر",
  "9–12 Months": "9–12 شهراً", "12–18 Months": "12–18 شهراً", "18–24 Months": "18–24 شهراً",
  "2–3 Years": "2–3 سنوات", "3–4 Years": "3–4 سنوات", "4–5 Years": "4–5 سنوات", "5–6 Years": "5–6 سنوات",
  "Your bag": "سلّتك", "Quantity": "الكمية", "Remove": "إزالة", "A lovely little total": "ملخص الطلب",
  "Subtotal": "المجموع الفرعي", "Shipping": "التوصيل", "Calculated at checkout": "يُحسب عند إتمام الطلب",
  "FREE": "مجاني", "Delivery {amount}": "التوصيل {amount}", "Cash on Delivery is available.": "الدفع نقداً عند الاستلام متاح.", "Total to pay on delivery": "المجموع عند الاستلام",
  "Have a promo code? Enter it at checkout. Review the confirmed total including delivery before ordering.": "لديك رمز ترويجي؟ أدخله عند إتمام الطلب. راجع المجموع المؤكّد شاملاً التوصيل قبل تقديم الطلب.",
  "Stock and your promo code are checked when you place the order.": "يتم التحقق من توفّر المنتجات ومن رمزك الترويجي عند تأكيد الطلب.",
  "We deliver all over Lebanon. Delivery is $5, and free on orders of $100 or more after any promo discount.": "نوصّل إلى جميع أنحاء لبنان. رسوم التوصيل 5$، والتوصيل مجاني للطلبات بقيمة 100$ أو أكثر بعد أي خصم ترويجي.",
  "Delivery is within Lebanon only. Cash on Delivery is available, with free delivery on orders of $100 or more.": "التوصيل داخل لبنان فقط. الدفع نقداً عند الاستلام متاح، والتوصيل مجاني للطلبات بقيمة 100$ أو أكثر.",
  "Boys & Girlz delivers within Lebanon only. Delivery costs $5, and it is free on orders of $100 or more after any promo discount. You see the delivery fee and the total to pay before you place the order. For the current delivery estimate, contact the shop.": "توصّل بويز آند غيرلز داخل لبنان فقط. رسوم التوصيل 5$، والتوصيل مجاني للطلبات بقيمة 100$ أو أكثر بعد أي خصم ترويجي. ترى رسوم التوصيل والمجموع المطلوب قبل تأكيد الطلب. لمعرفة موعد التوصيل المتوقع، تواصل مع المتجر.",
  "Estimated subtotal": "المجموع الفرعي التقديري", "USD": "دولار أميركي", "Cash on Delivery only": "الدفع نقداً عند الاستلام فقط",
  "Enter a promo code at checkout. Stock, discounts and final delivery cost are checked when the order is placed.": "يمكنك إدخال رمز الخصم عند إتمام الطلب. نتحقق من التوفّر والخصومات وتكلفة التوصيل النهائية عند تقديم الطلب.",
  "Lovely! Your shipping is on us.": "رائع! التوصيل مجاني لطلبك.",
  "Progress toward free shipping": "التقدّم نحو التوصيل المجاني", "Shipping and discounts shown in your bag.": "تظهر تفاصيل التوصيل والخصومات في سلّتك.",
  "A little closer to yours": "تابع لإتمام الطلب", "View your bag": "عرض السلة",
  "Continue to checkout": "المتابعة لإتمام الطلب", "A little empty, for now.": "سلّتك فارغة الآن.",
  "Your next favorite is waiting.": "منتجك المفضّل التالي بانتظارك.", "Let’s explore": "هيا نتسوّق",
  "A few lovely little things": "قطع صغيرة جميلة", "Your shopping bag.": "سلّة التسوّق.",
  "Your order qualifies for FREE delivery all over Lebanon.": "طلبك مؤهّل للتوصيل المجاني في جميع أنحاء لبنان.",
  "FREE delivery all over Lebanon on orders of {amount} or more.": "توصيل مجاني إلى جميع أنحاء لبنان للطلبات بقيمة {amount} أو أكثر.",
  "Keep exploring": "واصل التصفّح", "Good things are on their way.": "أشياء جميلة بانتظارك.",
  "Start with one little favorite.": "ابدأ بمنتج يعجبك.", "Shop the collection": "تسوّق المجموعة",
   "Checkout": "إتمام الطلب",
  "Cash on Delivery. Your total and item availability are verified when you place the order.": "الدفع نقداً عند الاستلام. نؤكد المجموع وتوفّر المنتجات عند تقديم الطلب.",
  "Delivery details": "بيانات التوصيل", "Review and order": "مراجعة الطلب وتأكيده",
  "Review your details": "راجع بياناتك", "Where should we deliver?": "إلى أين نوصّل طلبك؟",
  "Full name": "الاسم الكامل", "Lebanese mobile number": "رقم هاتف لبناني", "Email (optional)": "البريد الإلكتروني (اختياري)",
  "City or area": "المدينة أو المنطقة", "Street and building": "الشارع والمبنى", "Landmark (optional)": "معلم قريب (اختياري)",
  "Promo code (optional)": "رمز الخصم (اختياري)", "Governorate": "المحافظة", "Choose a governorate": "اختر المحافظة",
  "Beirut": "بيروت", "Mount Lebanon": "جبل لبنان", "North Lebanon": "الشمال", "Akkar": "عكار", "Bekaa": "البقاع",
  "Baalbek-Hermel": "بعلبك الهرمل", "South Lebanon": "الجنوب", "Nabatieh": "النبطية",
  "Delivery notes (optional)": "ملاحظات التوصيل (اختياري)", "Delivery in Lebanon": "التوصيل داخل لبنان",
  "Cash on Delivery": "الدفع نقداً عند الاستلام", "Edit details": "تعديل البيانات",
  "Cash on Delivery · Delivery timing confirmed with the shop": "الدفع نقداً عند الاستلام · يؤكد المتجر موعد التوصيل",
  "Payment method:": "طريقة الدفع:",
  "The server checks stock, promo eligibility and final shipping before accepting your order.": "نتحقق من توفّر المنتجات وصلاحية الخصم وتكلفة التوصيل النهائية قبل قبول طلبك.",
  "Order summary": "ملخص الطلب",
  "Final shipping, discounts and total are calculated on the server. No payment is collected online.": "تُحتسب تكلفة التوصيل والخصومات والمجموع النهائي عند تأكيد الطلب. لا يُحصّل أي مبلغ عبر الإنترنت.",
  "Checking your order…": "جارٍ التحقق من الطلب…", "Place Cash on Delivery order": "تأكيد طلب الدفع عند الاستلام",
  "Review order": "مراجعة الطلب", "Your order has been received.": "استلمنا طلبك.",
  "Continue shopping": "متابعة التسوّق", "Your bag is empty.": "سلّتك فارغة.",
  "Add an item before checking out.": "أضف منتجاً قبل إتمام الطلب.",
  "Join our little circle": "انضم إلى عائلتنا الصغيرة",
  "Be the first to know about new arrivals, special offers and more.": "كن أول من يعرف بالمنتجات الجديدة والعروض الخاصة.",
  "Newsletter": "النشرة البريدية", "Email address for newsletter": "البريد الإلكتروني للاشتراك في النشرة",
  "Thank you for joining!": "شكراً لانضمامك!", "Your email address": "بريدك الإلكتروني",
  "Joined": "تم الاشتراك", "Subscribe": "اشترك",
  "Chat on WhatsApp": "تحدث عبر واتساب", "Request order on WhatsApp": "اطلب عبر واتساب",
  "Removed from your wishlist": "أُزيل المنتج من المفضّلة", "A little favorite, saved for later": "حُفظ المنتج في المفضّلة",
  "Send your bag to Boys & Girlz on WhatsApp": "أرسل سلّتك إلى بويز آند غيرلز عبر واتساب",
  "Opens WhatsApp with your bag. The shop will confirm availability and delivery before your order is placed.": "يفتح واتساب مع تفاصيل سلّتك. يؤكد المتجر التوفّر والتوصيل قبل تثبيت الطلب.",
  "A little about us": "من نحن", "For their firsts.": "لخطواتهم الأولى.", "And everything after.": "ولكل ما يأتي بعدها.",
  "First smiles. First steps. The first time they insist on dressing themselves.": "الابتسامة الأولى. الخطوة الأولى. وأول مرة يصرّون فيها على اختيار ملابسهم بأنفسهم.",
  "Boys & Girlz is a children's clothing shop in Lebanon offering kids clothes, toys, accessories, maternity pieces, and Like New outlet finds for growing families.": "بويز آند غيرلز متجر ملابس أطفال في لبنان يقدّم ملابس الصغار والألعاب والإكسسوارات وملابس الأمومة وقطع الأوتليت شبه الجديدة للعائلات.",
  "What is Boys & Girlz?": "ما هو بويز آند غيرلز؟",
  "We are an online baby shop in Lebanon and a family-friendly retail destination where comfort, practical value, and cheerful design come first.": "نحن متجر إلكتروني للأطفال في لبنان، نختار المنتجات المريحة والعملية والجميلة للعائلة.",
  "Where do you ship?": "إلى أين توصلون؟", "We deliver all over Lebanon. Every order is prepared locally with care.": "نوصّل إلى جميع أنحاء لبنان. نجهّز كل طلب بعناية.",
  "Meet your next favorite": "اكتشف منتجك المفضّل", "Happy babies in soft blue and pink outfits": "أطفال سعداء بملابس زرقاء ووردية ناعمة",
  "Thoughtful details for the everyday.": "تفاصيل مدروسة لكل يوم.",
  "Comfort comes first": "الراحة أولاً", "Softness for their little adventures.": "نعومة لمغامراتهم الصغيرة.",
  "A little closer": "أقرب إليك", "Lovely things, delivered to your door.": "قطع جميلة تصلك إلى باب منزلك.",
  "We’re all ears": "نحن نصغي إليك", "A little hello goes a long way.": "يسرّنا أن نسمع منك.",
  "Questions about a little favorite? We’re here to help.": "هل لديك سؤال عن منتج؟ نحن هنا للمساعدة.",
  "Let’s talk.": "تحدث معنا.", "Visit us:": "زرنا:", "View map": "عرض الخريطة", "Opening hours:": "ساعات العمل:",
  "For sizing, delivery, or a little advice, send a note below.": "للاستفسار عن المقاسات أو التوصيل، أرسل لنا رسالة أدناه.",
  "We received your note.": "وصلتنا رسالتك.", "Thank you for getting in touch.": "شكراً لتواصلك معنا.",
  "Your name": "اسمك", "Email address": "البريد الإلكتروني", "Your little note": "رسالتك",
  "Sending…": "جارٍ الإرسال…", "Send message": "إرسال الرسالة",
  "Here for the little things": "نحن هنا لمساعدتك", "A little more help": "هل تحتاج للمزيد من المساعدة؟",
  "Boys & Girlz delivers all over Lebanon.": "توصّل بويز آند غيرلز إلى جميع أنحاء لبنان.",
   "We deliver all over Lebanon. Delivery is free on orders over $99, before promo discounts.": "نوصّل إلى جميع أنحاء لبنان، والتوصيل مجاني للطلبات التي تتجاوز 99$ قبل الخصومات.",
  "Delivery timing": "موعد التوصيل", "Please contact the shop for the current delivery estimate.": "تواصل مع المتجر لمعرفة موعد التوصيل المتوقع.",
  "Your order": "طلبك", "Cash on Delivery is available. Delivery charges and order availability are confirmed at checkout.": "الدفع نقداً عند الاستلام متاح. نؤكد رسوم التوصيل وتوفّر المنتجات عند إتمام الطلب.",
  "Returns and exchanges": "الإرجاع والاستبدال", "Please review the current returns policy before ordering.": "يُرجى مراجعة سياسة الإرجاع الحالية قبل الطلب.",
  "Current policy": "السياسة الحالية", "The returns policy has not been confirmed yet. Contact the shop before ordering if you need return or exchange details.": "لم تُؤكَّد سياسة الإرجاع بعد. تواصل مع المتجر قبل الطلب لمعرفة التفاصيل.",
  "Just the right little fit.": "المقاس المناسب للصغار.", "A simple starting point. Every little one grows differently.": "دليل بسيط للبدء. ينمو كل طفل بوتيرته الخاصة.",
  "Baby clothing": "ملابس الرضّع", "Available sizes vary by item. Check each product listing and contact us for measurements before ordering.": "تختلف المقاسات حسب المنتج. راجع صفحة كل منتج وتواصل معنا للحصول على القياسات قبل الطلب.",
  "Maternity clothing uses S, M, L, XL and XXL. Ask us for garment measurements to confirm the fit.": "تتوفر ملابس الأمومة بمقاسات S وM وL وXL وXXL. اسألنا عن قياسات القطعة للتأكد من الملاءمة.",
  "A little note": "ملاحظة صغيرة", "Measurements depend on the item. Contact us if a product does not yet list the details you need.": "تختلف القياسات حسب المنتج. تواصل معنا إذا لم تجد التفاصيل التي تحتاجها.",
  "Here to help": "هنا للمساعدة", "Frequently asked questions": "الأسئلة الشائعة",
  "Where does Boys & Girlz deliver?": "إلى أين توصل بويز آند غيرلز؟",
  "We deliver all over Lebanon. Delivery is free on orders over $99.": "نوصّل إلى جميع أنحاء لبنان. التوصيل مجاني للطلبات التي تتجاوز 99$.",
  "Can I pay on delivery?": "هل يمكنني الدفع عند الاستلام؟", "Cash on Delivery is available all over Lebanon.": "نعم، الدفع نقداً عند الاستلام متاح في جميع أنحاء لبنان.",
  "What is the returns policy?": "ما هي سياسة الإرجاع؟",
  "Our returns policy is being confirmed. Please contact the shop before ordering if you need return or exchange details.": "سياسة الإرجاع قيد التأكيد. يرجى التواصل مع المتجر قبل الطلب لمعرفة تفاصيل الإرجاع أو الاستبدال.",
  "How do I choose a size?": "كيف أختار المقاس؟",
  "Children's clothes use New Born through 5–6 Years. Maternity uses S through XXL. Check each product's available sizes and contact us for fit details.": "مقاسات الأطفال من حديث الولادة حتى 5–6 سنوات، ومقاسات الأمومة من S إلى XXL. راجع المقاسات المتاحة لكل منتج وتواصل معنا للاستفسار.",
  "What does Like New mean?": "ماذا تعني شبه جديدة؟", "Like New outlet items are pre-owned pieces in excellent condition at reduced prices.": "منتجات الأوتليت شبه الجديدة هي قطع مستعملة بحالة ممتازة وبأسعار مخفّضة.",
  "Product preview": "معاينة المنتج",
  "Page not found": "الصفحة غير موجودة", "Something went wrong": "حدث خطأ ما",
  "That page or product is no longer available.": "هذه الصفحة أو هذا المنتج لم يعد متوفراً.",
  "Please try again in a moment.": "يرجى المحاولة مجدداً بعد قليل.", "Back to the shop": "العودة إلى المتجر",
  "Verified product photography is being prepared. Please contact the shop for current photos before ordering.": "نعمل على تجهيز صور حقيقية للمنتج. تواصل مع المتجر للحصول على الصور الحالية قبل الطلب.",
  "Original Boys & Girlz blue B character": "حرف B الأزرق الأصلي من شعار بويز آند غيرلز",
  "Original Boys & Girlz pink G character": "حرف G الوردي الأصلي من شعار بويز آند غيرلز",
  "Original Boys & Girlz B and G characters": "شخصيتا B وG الأصليتان من شعار بويز آند غيرلز",
  "Ordering is not configured yet. Please contact the shop before placing an order.": "الطلبات غير مفعّلة حالياً. يرجى التواصل مع المتجر قبل تقديم الطلب.",
  "An item is unavailable. Please review your bag.": "أحد المنتجات غير متوفر. يرجى مراجعة سلّتك.",
  "Please check the order and delivery details.": "يرجى التحقق من بيانات الطلب والتوصيل.",
  "Promo code is unavailable for this order": "رمز الخصم غير متاح لهذا الطلب",
  "Duplicate product variants": "هناك خيارات مكررة للمنتج",
  "An item is no longer available in that quantity": "أحد المنتجات لم يعد متوفراً بهذه الكمية",
  "Promo code is unavailable": "رمز الخصم غير متاح", "An item went out of stock": "نفد أحد المنتجات من المخزون",
  "Newsletter signup is not available yet.": "الاشتراك في النشرة غير متاح حالياً.",
  "Please enter a valid email address.": "يرجى إدخال بريد إلكتروني صالح.",
  "Please wait before trying again.": "يرجى الانتظار قليلاً قبل المحاولة مجدداً.",
  "Contact form is not available yet. Please use Instagram for now.": "نموذج التواصل غير متاح حالياً. يرجى التواصل عبر إنستغرام.",
  "Please check your name, email and message.": "يرجى التحقق من الاسم والبريد الإلكتروني والرسالة.",
  "Our online collections": "مجموعاتنا عبر الإنترنت",
  "Browse our online collections, then contact Boys & Girlz on WhatsApp for current product photos, measurements and availability.": "تصفّح مجموعاتنا عبر الإنترنت، ثم تواصل مع بويز آند غيرلز عبر واتساب للحصول على صور المنتجات الحالية وقياساتها والتأكّد من توفّرها.",
  "Delivery and contact": "التوصيل والتواصل",
  "Delivery is within Lebanon only. Cash on Delivery is available, with free delivery on orders over $99.": "التوصيل داخل لبنان فقط. الدفع نقداً عند الاستلام متاح، والتوصيل مجاني للطلبات التي تتجاوز 99$.",
  "WhatsApp": "واتساب",
  "Cash on Delivery is available. Contact the shop to confirm availability, delivery charges and the final total for a WhatsApp order request.": "الدفع نقداً عند الاستلام متاح. تواصل مع المتجر لتأكيد توفّر المنتجات ورسوم التوصيل والمجموع النهائي عند طلب الشراء عبر واتساب.",
  "Boys & Girlz delivers within Lebanon only, with free delivery on orders over $99 before promo discounts. For the current delivery estimate or charges on a smaller order, contact the shop before ordering; availability, delivery charges and the final total are confirmed with the shop.": "توصّل بويز آند غيرلز داخل لبنان فقط، والتوصيل مجاني للطلبات التي تتجاوز 99$ قبل الخصومات الترويجية. لمعرفة موعد التوصيل المتوقع حالياً أو رسوم الطلبات الأصغر، تواصل مع المتجر قبل الطلب؛ إذ يؤكّد المتجر توفّر المنتجات ورسوم التوصيل والمجموع النهائي.",
  "Yes, Cash on Delivery is available for Boys & Girlz orders within Lebanon. If you request an order through WhatsApp, the shop confirms product availability, the delivery charge and the final total before the order is placed, so check those details in the conversation.": "نعم، الدفع نقداً عند الاستلام متاح لطلبات بويز آند غيرلز داخل لبنان. إذا طلبت الشراء عبر واتساب، يؤكّد المتجر توفّر المنتجات ورسوم التوصيل والمجموع النهائي قبل تثبيت الطلب، لذا راجع هذه التفاصيل في المحادثة.",
  "The Boys & Girlz returns and exchanges policy has not been confirmed for publication yet. Contact the shop before ordering to ask about eligibility, time limits and any conditions for the items you want; the website does not currently publish a confirmed return window.": "لم تُؤكَّد سياسة الإرجاع والاستبدال لدى بويز آند غيرلز للنشر بعد. تواصل مع المتجر قبل الطلب للاستفسار عن أهلية الإرجاع والمهلة وأي شروط تتعلّق بالمنتجات التي تريدها؛ فالموقع لا ينشر حالياً مهلة مؤكّدة للإرجاع.",
  "Check the available sizes for each item and ask Boys & Girlz for garment measurements before ordering. The children's size filters run from New Born to 5–6 Years, while maternity filters use S to XXL; availability and fit depend on the individual product and brand.": "راجع المقاسات المتاحة لكل منتج واطلب قياسات القطعة من بويز آند غيرلز قبل الطلب. تشمل خيارات تصفية مقاسات الأطفال حديث الولادة حتى 5–6 سنوات، بينما تشمل مقاسات الأمومة S إلى XXL؛ ويعتمد التوفّر والملاءمة على المنتج والعلامة التجارية.",
  "Like New outlet items are pre-owned pieces in excellent condition offered at reduced prices by Boys & Girlz. Before ordering, ask the shop for current photos, condition details and availability for the particular item, along with any measurements you need to check its fit.": "منتجات الأوتليت شبه الجديدة هي قطع مستعملة بحالة ممتازة تقدّمها بويز آند غيرلز بأسعار مخفّضة. قبل الطلب، اطلب من المتجر صوراً حالية وتفاصيل عن حالة القطعة المطلوبة وتوفّرها، بالإضافة إلى أي قياسات تحتاجها للتحقّق من ملاءمتها.",
};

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

// Arabic product names, descriptions and color names entered in the admin. The catalogue
// registers them as it loads, so every t(product.name) on the site picks them up. They are the
// same for every visitor, so one shared map is safe on the server too.
const catalogArabic = new Map<string, string>();
export function registerCatalogArabic(entries: [english: string, arabic: string | undefined][]) {
  for (const [english, arabicText] of entries) if (english && arabicText?.trim()) catalogArabic.set(english, arabicText.trim());
}

export function translate(text: string, language: Language) {
  if (language === "en") return text;
  const fromCatalog = catalogArabic.get(text);
  if (fromCatalog) return fromCatalog;
  if (arabic[text]) return arabic[text];
  if (text.startsWith("Shop ")) return `تسوّق ${arabic[text.slice(5)] || text.slice(5)}`;
  if (text.startsWith("Help: ")) return `المساعدة: ${arabic[text.slice(6)] || text.slice(6)}`;
  // Size labels from the catalogue ("6–7 Years", "12–18 Months", "One size") that the list above
  // doesn't name, so new sizes never show in English on Arabic pages.
  if (text === "One size") return "مقاس واحد";
  const size = text.match(/^(\d+)\s*[–-]\s*(\d+) (Years|Months)$/);
  if (size) {
    const upper = Number(size[2]);
    const unit = size[3] === "Years" ? (upper > 10 ? "سنة" : "سنوات") : (upper > 10 ? "شهراً" : "أشهر");
    return `${size[1]}–${size[2]} ${unit}`;
  }
  // The catalogue may store a straight apostrophe where the name list has a curly one.
  return productNames[text] || productNames[text.replace(/'/g, "’")] || text;
}

const LocaleContext = createContext<{ language: Language; setLanguage: (language: Language) => void; t: (text: string) => string } | null>(null);

export function LocaleProvider({ initialLanguage, children }: { initialLanguage: Language; children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);
  const location = useLocation();
  const navigate = useNavigate();
  const setLanguage = (next: Language) => {
    setLanguageState(next);
    document.cookie = `bg-language=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    void navigate(localizeTo(`${location.pathname}${location.search}${location.hash}`, next), { preventScrollReset: true });
  };
  useEffect(() => {
    // URL-specific HTML is identical for visitors and crawlers, independent of saved cookies.
    setLanguageState(initialLanguage);
  }, [initialLanguage]);
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);
  const t = (text: string) => translate(text, language);
  return <LocaleContext.Provider value={{ language, setLanguage, t }}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("LocaleProvider is required");
  return context;
}
