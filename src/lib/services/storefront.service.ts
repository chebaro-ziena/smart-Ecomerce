import { prisma } from "@/lib/prisma";

export type CategoryTile = {
  slug: string;
  name: string;
  productCount: number;
  imageUrl: string | null;
};

/** Categories for the storefront, each with its newest published product's image as cover. */
export async function getCategoryTiles(): Promise<CategoryTile[]> {
  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    select: {
      slug: true,
      name: true,
      _count: { select: { products: { where: { published: true } } } },
      products: {
        where: { published: true },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { imageUrl: true },
      },
    },
  });

  return categories.map((category) => ({
    slug: category.slug,
    name: category.name,
    productCount: category._count.products,
    imageUrl: category.products[0]?.imageUrl ?? null,
  }));
}

/** Real catalogue numbers for the homepage stats block. */
export async function getStoreStats() {
  const [productCount, categoryCount] = await Promise.all([
    prisma.product.count({ where: { published: true } }),
    prisma.category.count(),
  ]);

  return [
    { value: productCount, label: "Products listed" },
    { value: categoryCount, label: "Categories" },
  ];
}
