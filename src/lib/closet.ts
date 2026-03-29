import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { db, storage } from './firebase'
import type { ClothingItem, CreateClothingInput, UpdateClothingInput } from '../types/closet'

const toNullableNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const normalized = Number(value.replaceAll(',', '').trim())
    return Number.isFinite(normalized) ? normalized : null
  }
  return null
}

const mapToClothingItem = (id: string, rawData: Record<string, unknown>): ClothingItem => {
  const createdAt = rawData.createdAt instanceof Timestamp ? rawData.createdAt.toDate() : null
  const updatedAt = rawData.updatedAt instanceof Timestamp ? rawData.updatedAt.toDate() : null

  return {
    id,
    imageUrl: String(rawData.imageUrl ?? ''),
    imagePath: String(rawData.imagePath ?? ''),
    category: (rawData.category as ClothingItem['category']) ?? '상의',
    color: String(rawData.color ?? ''),
    season: String(rawData.season ?? ''),
    brand: String(rawData.brand ?? ''),
    purchasePlace: String(rawData.purchasePlace ?? ''),
    purchasePrice: toNullableNumber(rawData.purchasePrice),
    memo: String(rawData.memo ?? ''),
    createdAt,
    updatedAt,
  }
}

export const subscribeClosetItems = (
  uid: string,
  onData: (items: ClothingItem[]) => void
): Unsubscribe => {
  const itemsRef = collection(db, `users/${uid}/items`)
  const itemsQuery = query(itemsRef, orderBy('createdAt', 'desc'))

  return onSnapshot(itemsQuery, (snapshot) => {
    const mapped = snapshot.docs.map((itemDoc) =>
      mapToClothingItem(itemDoc.id, itemDoc.data() as Record<string, unknown>)
    )
    onData(mapped)
  })
}

export const createClosetItem = async (
  uid: string,
  file: File,
  input: CreateClothingInput
): Promise<void> => {
  const imagePath = `users/${uid}/items/${Date.now()}-${crypto.randomUUID()}-${file.name}`
  const imageRef = ref(storage, imagePath)

  await uploadBytes(imageRef, file, {
    contentType: file.type || 'application/octet-stream',
  })

  const imageUrl = await getDownloadURL(imageRef)

  await addDoc(collection(db, `users/${uid}/items`), {
    ...input,
    imageUrl,
    imagePath,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

export const deleteClosetItem = async (uid: string, item: ClothingItem): Promise<void> => {
  await deleteDoc(doc(db, `users/${uid}/items/${item.id}`))
  if (item.imagePath) {
    await deleteObject(ref(storage, item.imagePath))
  }
}

export const updateClosetItem = async (
  uid: string,
  itemId: string,
  input: UpdateClothingInput
): Promise<void> => {
  await updateDoc(doc(db, `users/${uid}/items/${itemId}`), {
    ...input,
    updatedAt: serverTimestamp(),
  })
}

export const migrateClosetItems = async (sourceUid: string, targetUid: string): Promise<number> => {
  if (!sourceUid || !targetUid || sourceUid === targetUid) {
    return 0
  }

  const sourceRef = collection(db, `users/${sourceUid}/items`)
  const snapshot = await getDocs(sourceRef)
  if (snapshot.empty) {
    return 0
  }

  const batch = writeBatch(db)

  snapshot.docs.forEach((itemDoc) => {
    const targetRef = doc(db, `users/${targetUid}/items/${itemDoc.id}`)
    batch.set(
      targetRef,
      {
        ...itemDoc.data(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    )
    batch.delete(itemDoc.ref)
  })

  await batch.commit()
  return snapshot.size
}
