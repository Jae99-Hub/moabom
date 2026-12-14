// 작품·명대사 공유 — 앱은 기기 공유창, 웹은 브라우저 공유창, 없으면 복사
import type { Item, Quote } from '../types'
import { TYPE_LABEL } from '../constants/itemMeta'
import { isNativeApp } from '../utils/platform'
import { showToast } from '../store/dialogs'

export type ShareResult = 'shared' | 'copied' | 'cancelled'

export function formatShareText(item: Item, quote?: Quote): string {
  if (quote) {
    return `“${quote.text}”\n— ${item.title}${quote.page_number ? `, p.${quote.page_number}` : ''}`
  }
  const head = `${item.title} (${TYPE_LABEL[item.item_type] ?? ''})${item.rating != null ? ` ★${item.rating}` : ''}`
  const review = item.review ? [...item.review].slice(0, 200).join('').trim() : ''
  return review ? `${head}\n${review}` : head
}

function isCancel(e: unknown): boolean {
  const err = e as { name?: string; message?: string } | null
  return err?.name === 'AbortError' || /cancel/i.test(err?.message ?? '')
}

export async function shareText(p: { title: string; text: string }): Promise<ShareResult> {
  try {
    if (isNativeApp()) {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title: p.title, text: p.text })
      return 'shared'
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title: p.title, text: p.text })
      return 'shared'
    }
  } catch (e) {
    if (isCancel(e)) return 'cancelled'
    // 그 밖의 실패는 복사로 넘어간다
  }
  try {
    await navigator.clipboard.writeText(p.text)
    showToast('복사했어요')
    return 'copied'
  } catch {
    showToast('공유하지 못했어요')
    return 'cancelled'
  }
}

// 공유 단추는 웹과 앱에서만 — 데스크톱(Electron)은 그대로 둔다
export function canShowShare(): boolean {
  return typeof window !== 'undefined' && !window.updaterBridge
}
