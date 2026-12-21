export interface Category {
  slug: string;
  name: string;
  shortName: string;
  description: string;
  accent: string;
}

export const categories: Category[] = [
  {
    slug: "local",
    name: "الكرة المحلية",
    shortName: "الرابطة الأولى",
    description: "أخبار ومتابعة الرابطة الجزائرية المحترفة الأولى ومواعيد الديربيات والقمة وتطورات الترتيب.",
    accent: "bg-emerald-700",
  },
  {
    slug: "africa",
    name: "الكرة الأفريقية",
    shortName: "أفريقيا",
    description: "مشوار الأندية الجزائرية في دوري أبطال أفريقيا وكأس الكونفدرالية ونتائج المجموعات.",
    accent: "bg-amber-600",
  },
  {
    slug: "national",
    name: "المنتخبات الوطنية",
    shortName: "المنتخبات",
    description: "متابعة منتخباتنا الوطنية وسيدات الخضر في المحافل القارية والعالمية.",
    accent: "bg-teal-700",
  },
  {
    slug: "analysis",
    name: "تحليلات وخطط",
    shortName: "تحليلات",
    description: "قراءات تكتيكية بسيطة وممتعة توضح للمشجع ما يحدث داخل المستطيل الأخضر.",
    accent: "bg-slate-800",
  },
  {
    slug: "gear",
    name: "معدات ولياقة",
    shortName: "معدات ولياقة",
    description: "أدلة عملية لاختيار أحذية ملاعب التورف والمستلزمات المناسبة والوقاية من الإصابات في الهواة.",
    accent: "bg-sky-700",
  },
];

export function getCategory(slug: string): Category {
  return categories.find((c) => c.slug === slug) || categories[0];
}

export function isValidCategory(slug: string): boolean {
  return categories.some((c) => c.slug === slug);
}
