export type ClothingCategory = '상의' | '하의' | '아우터' | '신발' | '액세서리'

export interface ClothingItem {
  id: string
  imageUrl: string
  imagePath: string
  category: ClothingCategory
  color: string
  season: string
  brand: string
  purchasePlace: string
  purchasePrice: number | null
  memo: string
  createdAt: Date | null
  updatedAt: Date | null
}

export interface CreateClothingInput {
  category: ClothingCategory
  color: string
  season: string
  brand: string
  purchasePlace: string
  purchasePrice: number | null
  memo: string
}

export interface UpdateClothingInput {
  category: ClothingCategory
  color: string
  season: string
  brand: string
  purchasePlace: string
  purchasePrice: number | null
  memo: string
}
