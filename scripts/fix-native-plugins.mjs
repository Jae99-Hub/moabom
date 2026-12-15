// npm install 뒤에 자동으로 돈다(package.json의 postinstall).
// 네이티브 플러그인 중 최신 Android 빌드 도구(AGP 9)가 거부하는 설정을 고친다.
// 파일이 없거나 이미 고쳐져 있으면 아무것도 하지 않는다(웹·데스크톱 설치에서도 안전).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const fixes = [
  {
    // @capacitor-community/apple-sign-in 7.1.0: AGP 9는 'proguard-android.txt'를 받지 않는다.
    // 이 플러그인은 minifyEnabled false라 바꿔도 동작은 같다.
    file: 'node_modules/@capacitor-community/apple-sign-in/android/build.gradle',
    from: "getDefaultProguardFile('proguard-android.txt')",
    to: "getDefaultProguardFile('proguard-android-optimize.txt')"
  }
]

for (const { file, from, to } of fixes) {
  if (!existsSync(file)) continue
  const text = readFileSync(file, 'utf8')
  if (!text.includes(from)) continue
  writeFileSync(file, text.split(from).join(to))
  console.log(`[fix-native-plugins] ${file} 고침`)
}
