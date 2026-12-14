import type { Anthology } from './anthology'

export type ItemType = 'book' | 'movie' | 'drama' | 'documentary'
export type ItemStatus = 'want' | 'reading' | 'done' | 'dropped'

export interface Item {
  id: number
  title: string
  original_title: string | null
  item_type: ItemType
  cover_path: string | null
  backdrop_path: string | null
  author: string | null
  publisher: string | null
  isbn: string | null
  page_count: number | null
  current_page: number
  director: string | null
  platform: string | null
  tmdb_id: number | null
  google_books_id: string | null
  genre: string | null
  year: number | null
  overview: string | null
  rating: number | null
  status: ItemStatus
  review: string | null
  read_date: string | null
  created_at: string
  updated_at: string
  deleted_at?: string | null
}

export type ItemFormData = Omit<Item, 'id' | 'created_at' | 'updated_at' | 'deleted_at'>

/** 휴지통 항목 — 동기화 식별자 포함 (클라우드 영구삭제용) */
export interface TrashItem extends Item {
  server_id: number | null
  deleted_at: string | null
}

/** 자동 로컬 백업 파일 정보 */
export interface AutoBackupInfo {
  name: string
  path: string
  size: number
  mtime: number
}

/** 현재 화면에 안 잡히는(다른 스코프) 로컬 항목 정보 */
export interface OtherScopeInfo {
  loggedIn: boolean
  anon: number
  otherAccount: number
}

export interface Quote {
  id: number
  item_id: number
  text: string
  page_number: number | null
  episode_number: number | null
  note: string | null
  created_at: string
}

export interface QuoteSearchResult extends Quote {
  item_title: string
  item_type: string
  cover_path: string | null
}

export type SortOption = 'date_desc' | 'date_asc' | 'rating_desc' | 'rating_asc' | 'title_asc'

export interface FilterState {
  type: ItemType | 'all'
  status: ItemStatus | 'all'
  genre: string | 'all'
  sort: SortOption
  search: string
  searchMode: 'title' | 'quote'
}

export interface GoogleBookResult {
  google_books_id: string
  title: string
  original_title: string
  author: string
  publisher: string
  isbn: string
  page_count: number | null
  year: string | null
  overview: string
  cover_path: string | null
  genre: string
}

export interface TmdbResult {
  tmdb_id: number
  title: string
  original_title: string
  item_type: string
  cover_path: string | null
  backdrop_path: string | null
  year: string | null
  overview: string
  genre: string
  director: string
  vote_average: number
}

declare global {
  interface Window {
    api: {
      items: {
        getAll: () => Promise<Item[]>
        insert: (data: ItemFormData) => Promise<Item>
        update: (id: number, data: Partial<ItemFormData>) => Promise<unknown>
        delete: (id: number) => Promise<void>
        scopeInfo: () => Promise<OtherScopeInfo>
        importOtherScope: (source: 'anon' | 'otherAccount') => Promise<{ imported: number; skipped: number; failed?: number }>
      }
      quotes: {
        getByItemId: (itemId: number) => Promise<Quote[]>
        search: (query: string) => Promise<QuoteSearchResult[]>
        insert: (data: Omit<Quote, 'id' | 'created_at'>) => Promise<Quote>
        update: (id: number, data: Partial<Pick<Quote, 'text' | 'page_number' | 'episode_number' | 'note'>>) => Promise<unknown>
        delete: (id: number) => Promise<void>
      }
      books: {
        search: (query: string) => Promise<GoogleBookResult[]>
      }
      tmdb: {
        search: (query: string) => Promise<TmdbResult[]>
      }
      image: {
        pick: () => Promise<string | null>
      }
      db: {
        backup: () => Promise<{ success: boolean; path?: string; error?: string }>
        restore: () => Promise<{ success: boolean; error?: string }>
      }
      backup: {
        run: (force?: boolean) => Promise<{ success: boolean; path?: string; skipped?: boolean }>
        list: () => Promise<AutoBackupInfo[]>
        restoreFrom: (filePath: string) => Promise<{ success: boolean; error?: string }>
        openFolder: () => Promise<{ success: boolean }>
        status: () => Promise<{ lastAt: string; dir: string }>
        chooseDir: () => Promise<{ success: boolean; error?: string; canceled?: boolean }>
      }
      sync: {
        getDirtyItems: () => Promise<Record<string, unknown>[]>
        getDirtyQuotes: () => Promise<Record<string, unknown>[]>
        markItemSynced: (localId: number, serverId: number, seenUpdatedAt?: string) => Promise<void>
        markQuoteSynced: (localId: number, serverId: number, seenUpdatedAt?: string) => Promise<void>
        getCoverPushItems: () => Promise<{ id: number; server_id: number; cover_path: string }[]>
        markCoverPushed: (localId: number) => Promise<void>
        upsertItemFromCloud: (cloudItem: unknown) => Promise<void>
        upsertItemsFromCloud: (rows: unknown[]) => Promise<void>
        upsertQuotesFromCloud: (rows: unknown[]) => Promise<void>
        getLastSyncAt: (userId?: string) => Promise<string>
        setLastSyncAt: (ts: string, userId?: string) => Promise<void>
        clearItemDirty: (localId: number, seenUpdatedAt?: string) => Promise<void>
        clearQuoteDirty: (localId: number, seenUpdatedAt?: string) => Promise<void>
        // 작품집 (데스크톱만 — 웹은 클라우드에 바로 쓴다)
        getDirtyAnthologies?: () => Promise<Record<string, unknown>[]>
        markAnthologySynced?: (id: string, seenUpdatedAt?: string) => Promise<void>
        upsertAnthologiesFromCloud?: (rows: unknown[]) => Promise<void>
        getAnthologySyncAt?: (userId: string) => Promise<string>
        setAnthologySyncAt?: (ts: string, userId: string) => Promise<void>
      }
      /** 작품집 — 담은 글의 사본만 저장한다. 원래 기록(items·quotes)과는 따로 */
      anthologies: {
        list: () => Promise<Anthology[]>
        /** 저장했으면 true. 지운 작품집·다른 계정의 작품집이면 false */
        save: (doc: Pick<Anthology, 'id' | 'title' | 'entries' | 'created_at'>) => Promise<boolean>
        remove: (id: string) => Promise<boolean>
        restore: (id: string) => Promise<boolean>
        /** 데스크톱만: 지금 그려 둔 인쇄 지면을 PDF 파일로 */
        savePdf?: (title: string) => Promise<{ success: boolean; path?: string; canceled?: boolean; error?: string }>
        openLastPdf?: () => Promise<boolean>
      }
      trash: {
        getAll: () => Promise<TrashItem[]>
        restore: (id: number) => Promise<void>
        /** 휴지통에 있던 항목만 지우고 지웠으면 true (그사이 복원된 항목은 false) */
        purge: (id: number) => Promise<boolean>
        purgeExpired: (days: number) => Promise<void>
      }
    }
    authBridge?: {
      openExternal: (url: string) => Promise<void>
      onCallback: (callback: (url: string) => void) => void
      setCurrentUser: (userId: string | null) => Promise<void>
    }
    updaterBridge?: {
      onAvailable: (cb: (version: string) => void) => () => void
      onProgress: (cb: (pct: number) => void) => () => void
      onDownloaded: (cb: () => void) => () => void
      onNotAvailable: (cb: () => void) => () => void
      onError: (cb: (msg: string) => void) => () => void
      checkForUpdates: () => Promise<void>
      startDownload: () => Promise<void>
      install: () => Promise<void>
      getVersion: () => Promise<string>
    }
  }
}
