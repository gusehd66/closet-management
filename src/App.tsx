import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { FirebaseError } from 'firebase/app'
import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  signInWithEmailAndPassword,
  signOut,
  linkWithCredential,
  type User,
} from 'firebase/auth'
import './App.css'
import { auth } from './lib/firebase'
import { createClosetItem, deleteClosetItem, subscribeClosetItems, updateClosetItem } from './lib/closet'
import type { ClothingCategory, ClothingItem } from './types/closet'

const CATEGORIES: ClothingCategory[] = ['상의', '하의', '아우터', '신발', '액세서리']
const SEASONS = ['봄', '여름', '가을', '겨울', '사계절']
const PRESET_COLORS = ['블랙', '화이트', '그레이', '네이비', '베이지', '브라운', '그린', '블루']
const PRESET_BRANDS = ['ZARA', 'UNIQLO', 'H&M', 'Nike', 'Adidas']

const parsePriceInput = (value: string): number | null => {
  const normalized = value.replaceAll(',', '').trim()
  if (!normalized) {
    return null
  }
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

const formatPrice = (value: number | null): string => {
  if (value === null) {
    return '-'
  }
  return `${value.toLocaleString('ko-KR')}원`
}

const resizeImage = (file: File, maxWidth = 1024): Promise<Blob> => {
  return new Promise((resolve) => {
    const img = new Image()
    const reader = new FileReader()

    reader.onload = (event) => {
      img.src = event.target?.result as string
    }

    img.onload = () => {
      if (!img.width || !img.height) {
        resolve(file)
        return
      }
      const scale = Math.min(1, maxWidth / img.width)
      const canvas = document.createElement('canvas')
      canvas.width = img.width * scale
      canvas.height = img.height * scale

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(file)
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

      canvas.toBlob(
        (blob) => {
          resolve(blob ?? file)
        },
        'image/jpeg',
        0.8
      )
    }

    reader.readAsDataURL(file)
  })
}

const removeBackgroundBlob = async (image: Blob): Promise<Blob> => {
  const { removeBackground } = await import('@imgly/background-removal')
  const resultBlob: Blob = await removeBackground(image, {
    output: { format: 'image/png' },
  })
  return resultBlob
}

const toFriendlyError = (error: unknown, fallback: string): string => {
  if (!(error instanceof FirebaseError)) {
    return fallback
  }

  if (error.code === 'storage/unauthorized') {
    return 'Storage 권한 오류입니다. Storage Rules와 로그인 상태를 확인해주세요.'
  }
  if (error.code === 'storage/bucket-not-found') {
    return 'Storage 버킷을 찾을 수 없습니다. .env.local 의 VITE_FIREBASE_STORAGE_BUCKET 값을 확인해주세요.'
  }
  if (error.code === 'storage/unknown' || error.code === 'storage/retry-limit-exceeded') {
    return 'Storage 요청이 실패했습니다. 버킷/CORS/네트워크 설정을 확인해주세요.'
  }
  if (error.code === 'auth/email-already-in-use') {
    return '이미 사용 중인 이메일입니다. 이메일 로그인을 시도하거나 다른 이메일을 사용해주세요.'
  }
  if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
    return '이메일 또는 비밀번호가 올바르지 않습니다.'
  }
  if (error.code === 'auth/user-not-found') {
    return '해당 이메일의 계정을 찾을 수 없습니다. 회원가입을 먼저 진행해주세요.'
  }
  if (error.code.startsWith('auth/')) {
    return `인증 처리에 실패했습니다. (${error.code})`
  }

  return `${fallback} (${error.code})`
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [items, setItems] = useState<ClothingItem[]>([])
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [category, setCategory] = useState<ClothingCategory>('상의')
  const [color, setColor] = useState('')
  const [season, setSeason] = useState('사계절')
  const [brand, setBrand] = useState('')
  const [purchasePlace, setPurchasePlace] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [memo, setMemo] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [filterCategory, setFilterCategory] = useState<'전체' | ClothingCategory>('전체')
  const [searchTerm, setSearchTerm] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editCategory, setEditCategory] = useState<ClothingCategory>('상의')
  const [editColor, setEditColor] = useState('')
  const [editSeason, setEditSeason] = useState('사계절')
  const [editBrand, setEditBrand] = useState('')
  const [editPurchasePlace, setEditPurchasePlace] = useState('')
  const [editPurchasePrice, setEditPurchasePrice] = useState('')
  const [editMemo, setEditMemo] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isEditingSaving, setIsEditingSaving] = useState(false)
  const [isAuthBusy, setIsAuthBusy] = useState(false)
  const [useAutoBackgroundRemoval, setUseAutoBackgroundRemoval] = useState(true)
  const [resizedBlob, setResizedBlob] = useState<Blob | null>(null)
  const [bgRemovedBlob, setBgRemovedBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewChoice, setPreviewChoice] = useState<'original' | 'removed'>('original')
  const [isPreparingImage, setIsPreparingImage] = useState(false)
  const [viewItem, setViewItem] = useState<ClothingItem | null>(null)
  const [activePage, setActivePage] = useState<'upload' | 'list'>('upload')
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      try {
        setUser(currentUser)
        if (!currentUser) {
          setNotice('로그인 후 내 옷장을 불러올 수 있습니다.')
        } else if (currentUser.isAnonymous) {
          setNotice('익명 모드입니다. Google 계정을 연결하면 데이터가 계정에 귀속됩니다.')
        } else {
          const email = currentUser.email ?? 'Google 계정'
          setNotice(`${email} 로 로그인됨`)
        }
      } catch (error) {
        setError(toFriendlyError(error, '로그인에 실패했습니다. Firebase 설정을 확인해주세요.'))
      } finally {
        setIsLoading(false)
        setIsAuthBusy(false)
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (!user) {
      setItems([])
      return
    }
    const unsubscribe = subscribeClosetItems(user.uid, setItems)
    return unsubscribe
  }, [user])

  const filteredItems = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase()
    return items.filter((item) => {
      const matchesCategory = filterCategory === '전체' || item.category === filterCategory
      if (!matchesCategory) {
        return false
      }
      if (!normalizedSearch) {
        return true
      }
      const target = `${item.category} ${item.color} ${item.season} ${item.brand} ${item.purchasePlace} ${item.purchasePrice ?? ''} ${item.memo}`.toLowerCase()
      return target.includes(normalizedSearch)
    })
  }, [filterCategory, items, searchTerm])

  const colorSuggestions = useMemo(() => {
    const colorSet = new Set(PRESET_COLORS)
    items.forEach((item) => {
      if (item.color.trim()) {
        colorSet.add(item.color.trim())
      }
    })
    return [...colorSet]
  }, [items])

  const brandSuggestions = useMemo(() => {
    const brandSet = new Set(PRESET_BRANDS)
    items.forEach((item) => {
      if (item.brand.trim()) {
        brandSet.add(item.brand.trim())
      }
    })
    return [...brandSet]
  }, [items])

  const handleEmailSignUp = async () => {
    try {
      setError('')
      setIsAuthBusy(true)
      if (!email || !password) {
        setError('이메일과 비밀번호를 모두 입력해주세요.')
        setIsAuthBusy(false)
        return
      }
      const currentUser = auth.currentUser
      if (currentUser?.isAnonymous) {
        const credential = EmailAuthProvider.credential(email, password)
        await linkWithCredential(currentUser, credential)
      } else {
        await createUserWithEmailAndPassword(auth, email, password)
      }
      setNotice('이메일 계정이 생성되었습니다.')
    } catch (error) {
      setError(toFriendlyError(error, '이메일 회원가입에 실패했습니다.'))
    } finally {
      setIsAuthBusy(false)
    }
  }

  const handleEmailSignIn = async () => {
    try {
      setError('')
      setIsAuthBusy(true)
      if (!email || !password) {
        setError('이메일과 비밀번호를 모두 입력해주세요.')
        setIsAuthBusy(false)
        return
      }
      const currentUser = auth.currentUser
      if (currentUser?.isAnonymous) {
        const credential = EmailAuthProvider.credential(email, password)
        await linkWithCredential(currentUser, credential)
      } else {
        await signInWithEmailAndPassword(auth, email, password)
      }
      setNotice('이메일로 로그인되었습니다.')
    } catch (error) {
      setError(toFriendlyError(error, '이메일 로그인에 실패했습니다.'))
    } finally {
      setIsAuthBusy(false)
    }
  }

  const handleLogout = async () => {
    try {
      setError('')
      setIsAuthBusy(true)
      await signOut(auth)
    } catch (error) {
      setError(toFriendlyError(error, '로그아웃에 실패했습니다.'))
      setIsAuthBusy(false)
    }
  }

  const resetCreateForm = () => {
    setSelectedFile(null)
    setCategory('상의')
    setColor('')
    setSeason('사계절')
    setBrand('')
    setPurchasePlace('')
    setPurchasePrice('')
    setMemo('')
    setResizedBlob(null)
    setBgRemovedBlob(null)
    setPreviewUrl(null)
    setPreviewChoice('original')
  }

  const startEdit = (item: ClothingItem) => {
    setEditingId(item.id)
    setEditCategory(item.category)
    setEditColor(item.color)
    setEditSeason(item.season || '사계절')
    setEditBrand(item.brand)
    setEditPurchasePlace(item.purchasePlace)
    setEditPurchasePrice(item.purchasePrice === null ? '' : String(item.purchasePrice))
    setEditMemo(item.memo)
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditCategory('상의')
    setEditColor('')
    setEditSeason('사계절')
    setEditBrand('')
    setEditPurchasePlace('')
    setEditPurchasePrice('')
    setEditMemo('')
  }

  const updatePreviewUrl = (blob: Blob | null) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    if (!blob) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(blob)
    setPreviewUrl(url)
  }

  const handleFileChange = async (file: File | null) => {
    setSelectedFile(file)
    setResizedBlob(null)
    setBgRemovedBlob(null)
    updatePreviewUrl(null)
    if (!file) {
      return
    }

    setIsPreparingImage(true)
    try {
      const resized = await resizeImage(file, 1024)
      setResizedBlob(resized)

      if (useAutoBackgroundRemoval) {
        try {
          const removed = await removeBackgroundBlob(resized)
          setBgRemovedBlob(removed)
          setPreviewChoice('removed')
          updatePreviewUrl(removed)
        } catch (error) {
          console.error(error)
          setNotice('배경 제거에 실패했습니다. 원본 이미지를 사용합니다.')
          setPreviewChoice('original')
          updatePreviewUrl(resized)
        }
      } else {
        setPreviewChoice('original')
        updatePreviewUrl(resized)
      }
    } finally {
      setIsPreparingImage(false)
    }
  }

  const saveEdit = async (itemId: string) => {
    if (!user) {
      return
    }
    try {
      setError('')
      setIsEditingSaving(true)
      await updateClosetItem(user.uid, itemId, {
        category: editCategory,
        color: editColor,
        season: editSeason,
        brand: editBrand,
        purchasePlace: editPurchasePlace,
        purchasePrice: parsePriceInput(editPurchasePrice),
        memo: editMemo,
      })
      cancelEdit()
    } catch (error) {
      setError(toFriendlyError(error, '수정에 실패했습니다.'))
    } finally {
      setIsEditingSaving(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!user) {
      setError('로그인 상태를 확인하는 중입니다.')
      return
    }
    if (!selectedFile) {
      setError('사진을 먼저 선택해주세요.')
      return
    }

    setError('')
    setIsSaving(true)
    try {
      let imageBlobToUpload: Blob | null = null
      if (previewChoice === 'removed' && bgRemovedBlob) {
        imageBlobToUpload = bgRemovedBlob
      } else if (resizedBlob) {
        imageBlobToUpload = resizedBlob
      } else {
        imageBlobToUpload = await resizeImage(selectedFile, 1024)
      }

      const extFromType =
        imageBlobToUpload.type === 'image/png'
          ? 'png'
          : imageBlobToUpload.type === 'image/jpeg'
            ? 'jpg'
            : 'png'
      const baseName = selectedFile.name.replace(/\.[^.]+$/, '')
      const fileForUpload = new File(
        [imageBlobToUpload],
        `${baseName}-${previewChoice === 'removed' ? 'no-bg' : 'orig'}.${extFromType}`,
        {
          type: imageBlobToUpload.type || 'image/png',
          lastModified: Date.now(),
        }
      )

      await createClosetItem(user.uid, fileForUpload, {
        category,
        color,
        season,
        brand,
        purchasePlace,
        purchasePrice: parsePriceInput(purchasePrice),
        memo,
      })
      resetCreateForm()
    } catch (error) {
      setError(toFriendlyError(error, '업로드에 실패했습니다. 권한 및 네트워크를 확인해주세요.'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (item: ClothingItem) => {
    if (!user) {
      return
    }
    try {
      await deleteClosetItem(user.uid, item)
    } catch (error) {
      setError(toFriendlyError(error, '삭제에 실패했습니다.'))
    }
  }

  return (
    <main className="app">
      <header className="topbar">
        <div>
          <h1>내 옷장 관리</h1>
          <p className="sub">iPhone PWA + Firebase MVP</p>
        </div>
        {user && (
          <>
            <button
              type="button"
              className="menu-toggle"
              aria-label="메뉴 열기"
              onClick={() => setIsMenuOpen((prev) => !prev)}
            >
              ☰
            </button>
            <nav className={`nav-links ${isMenuOpen ? 'open' : ''}`}>
              <button
                type="button"
                className={activePage === 'upload' ? 'nav-active' : ''}
                onClick={() => {
                  setActivePage('upload')
                  setIsMenuOpen(false)
                }}
              >
                옷 등록
              </button>
              <button
                type="button"
                className={activePage === 'list' ? 'nav-active' : ''}
                onClick={() => {
                  setActivePage('list')
                  setIsMenuOpen(false)
                }}
              >
                옷 목록
              </button>
            </nav>
          </>
        )}
      </header>

      {isLoading && <p className="notice">로그인 상태를 확인하는 중...</p>}
      {!isLoading && notice && <p className="notice">{notice}</p>}
      {error && <p className="error">{error}</p>}

      <section className="panel auth">
        <div className="auth-info">
          <strong>
            {!user ? '로그아웃 상태' : user.email ?? '이메일 사용자'}
          </strong>
          <span>{user?.uid ? `UID: ${user.uid.slice(0, 8)}...` : '인증 정보 없음'}</span>
        </div>
        <div className="auth-actions">
          {user && (
            <button type="button" className="secondary" onClick={handleLogout} disabled={isAuthBusy || isLoading}>
              로그아웃
            </button>
          )}
        </div>
        {!user && (
          <div className="auth-email">
            <input
              type="email"
              placeholder="이메일"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <input
              type="password"
              placeholder="비밀번호 (6자 이상)"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <div className="auth-email-actions">
              <button type="button" onClick={handleEmailSignIn} disabled={isAuthBusy || isLoading}>
                이메일 로그인
              </button>
              <button type="button" className="secondary" onClick={handleEmailSignUp} disabled={isAuthBusy || isLoading}>
                이메일 회원가입
              </button>
            </div>
          </div>
        )}
      </section>

      {user && activePage === 'upload' && (
        <section className="panel">
          <h2>옷 등록</h2>
          <form onSubmit={handleSubmit} className="form">
            <label>
              사진
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  void handleFileChange(event.target.files?.[0] ?? null)
                }}
              />
            </label>

            <label>
              카테고리
              <select value={category} onChange={(event) => setCategory(event.target.value as ClothingCategory)}>
                {CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>

            <label>
              색상
              <input
                value={color}
                list="color-suggestions"
                onChange={(event) => setColor(event.target.value)}
                placeholder="예: 블랙"
              />
            </label>

            <label>
              계절
              <select value={season} onChange={(event) => setSeason(event.target.value)}>
                {SEASONS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>

            <label>
              브랜드
              <input
                value={brand}
                list="brand-suggestions"
                onChange={(event) => setBrand(event.target.value)}
                placeholder="선택 입력"
              />
            </label>

            <label>
              구매처
              <input value={purchasePlace} onChange={(event) => setPurchasePlace(event.target.value)} placeholder="예: 무신사" />
            </label>

            <label>
              구매가격
              <input
                inputMode="numeric"
                value={purchasePrice}
                onChange={(event) => setPurchasePrice(event.target.value)}
                placeholder="예: 59000"
              />
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={useAutoBackgroundRemoval}
                onChange={(event) => setUseAutoBackgroundRemoval(event.target.checked)}
              />
              <span>자동 배경 제거하기 (권장)</span>
            </label>

            <label>
              메모
              <textarea value={memo} onChange={(event) => setMemo(event.target.value)} rows={3} />
            </label>

            <button type="submit" disabled={isSaving || isLoading}>
              {isSaving ? '업로드 중...' : '등록하기'}
            </button>
          </form>
          <datalist id="color-suggestions">
            {colorSuggestions.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          <datalist id="brand-suggestions">
            {brandSuggestions.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </section>
      )}

      {resizedBlob && previewUrl && activePage === 'upload' && (
        <section className="panel">
          <h2>이미지 미리보기</h2>
          {isPreparingImage && <p className="notice">이미지를 준비하는 중...</p>}
          <img src={previewUrl} alt="미리보기" style={{ width: '100%', borderRadius: 8 }} />
          <div className="row-actions">
            <button
              type="button"
              onClick={() => {
                if (bgRemovedBlob) {
                  setPreviewChoice('removed')
                  updatePreviewUrl(bgRemovedBlob)
                }
              }}
              disabled={!bgRemovedBlob}
            >
              배경 제거본 사용
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setPreviewChoice('original')
                updatePreviewUrl(resizedBlob)
              }}
            >
              원본 사용
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!resizedBlob) {
                  return
                }
                setIsPreparingImage(true)
                try {
                  const removed = await removeBackgroundBlob(resizedBlob)
                  setBgRemovedBlob(removed)
                  setPreviewChoice('removed')
                  updatePreviewUrl(removed)
                } catch (error) {
                  console.error(error)
                  setError('배경 제거를 다시 시도하는 중 오류가 발생했습니다.')
                } finally {
                  setIsPreparingImage(false)
                }
              }}
            >
              배경 제거 다시 시도
            </button>
          </div>
        </section>
      )}

      {viewItem && (
        <div className="image-modal" onClick={() => setViewItem(null)}>
          <div
            className="image-modal-content"
            onClick={(event) => {
              event.stopPropagation()
            }}
          >
            <button
              type="button"
              className="image-modal-close"
              onClick={() => setViewItem(null)}
            >
              닫기
            </button>
            <img src={viewItem.imageUrl} alt={`${viewItem.category} 크게 보기`} />
            <div className="image-modal-meta">
              <strong>{viewItem.category}</strong>
              <span>{viewItem.color || '-'}</span>
              <span>{viewItem.season || '-'}</span>
              <span>{viewItem.brand || '-'}</span>
              <span>구매처: {viewItem.purchasePlace || '-'}</span>
              <span>구매가격: {formatPrice(viewItem.purchasePrice)}</span>
              {viewItem.memo && <p>{viewItem.memo}</p>}
            </div>
          </div>
        </div>
      )}

      {user && activePage === 'list' && (
        <section className="panel">
          <div className="toolbar">
            <h2>옷 목록 ({filteredItems.length})</h2>
            <div className="toolbar-controls">
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="색상/브랜드/구매처/가격/메모 검색"
              />
              <select
                value={filterCategory}
                onChange={(event) => setFilterCategory(event.target.value as '전체' | ClothingCategory)}
              >
                <option value="전체">전체</option>
                {CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid">
            {filteredItems.map((item) => (
              <article className="card" key={item.id}>
                <img
                  src={item.imageUrl}
                  alt={`${item.category} 사진`}
                  loading="lazy"
                  className="clickable-image"
                  onClick={() => setViewItem(item)}
                />
                {editingId === item.id ? (
                  <div className="form compact">
                    <label>
                      카테고리
                      <select value={editCategory} onChange={(event) => setEditCategory(event.target.value as ClothingCategory)}>
                        {CATEGORIES.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      색상
                      <input value={editColor} list="color-suggestions" onChange={(event) => setEditColor(event.target.value)} />
                    </label>
                    <label>
                      계절
                      <select value={editSeason} onChange={(event) => setEditSeason(event.target.value)}>
                        {SEASONS.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      브랜드
                      <input value={editBrand} list="brand-suggestions" onChange={(event) => setEditBrand(event.target.value)} />
                    </label>
                    <label>
                      구매처
                      <input value={editPurchasePlace} onChange={(event) => setEditPurchasePlace(event.target.value)} />
                    </label>
                    <label>
                      구매가격
                      <input
                        inputMode="numeric"
                        value={editPurchasePrice}
                        onChange={(event) => setEditPurchasePrice(event.target.value)}
                      />
                    </label>
                    <label>
                      메모
                      <textarea value={editMemo} rows={2} onChange={(event) => setEditMemo(event.target.value)} />
                    </label>
                    <div className="row-actions">
                      <button type="button" onClick={() => saveEdit(item.id)} disabled={isEditingSaving}>
                        저장
                      </button>
                      <button type="button" className="secondary" onClick={cancelEdit} disabled={isEditingSaving}>
                        취소
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="meta">
                      <strong>{item.category}</strong>
                      <span>{item.color || '-'}</span>
                      <span>{item.season || '-'}</span>
                      <span>{item.brand || '-'}</span>
                      <span>구매처: {item.purchasePlace || '-'}</span>
                      <span>구매가격: {formatPrice(item.purchasePrice)}</span>
                      <small>{item.createdAt ? item.createdAt.toLocaleDateString() : '-'}</small>
                    </div>
                    {item.memo && <p className="memo">{item.memo}</p>}
                    <div className="row-actions">
                      <button type="button" className="secondary" onClick={() => startEdit(item)}>
                        수정
                      </button>
                      <button type="button" className="danger" onClick={() => handleDelete(item)}>
                        삭제
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}

export default App
