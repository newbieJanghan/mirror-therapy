<p align="center"><img src=".github/assets/icon.png" width="112" alt="거울치료 아이콘"></p>

<h1 align="center">거울치료</h1>

<p align="center">무작위로 거울을 띄워 지금 내 자세를 보여 주는 작은 Mac 메뉴 막대 앱입니다.<br>흐트러진 자세를 알아차리고 바로잡아 보세요.</p>

<p align="center">
  <a href="https://github.com/newbieJanghan/mirror-therapy/releases/latest"><b>macOS용 다운로드</b></a> ·
  <a href="README.md">English</a>
</p>

<p align="center"><img src=".github/assets/hero.png" width="100%" alt="실제 화면: 코드 편집기 위에 머리와 어깨 점선 가이드가 있는 둥근 거울이 떠 있는 모습. 얼굴은 스티커로 가렸습니다"></p>

- **예고 없이 나타납니다.** 기본 설정에서는 15–45분마다 5–8초 동안 표시됩니다.
- **자세 가이드가 있습니다.** 점선에 머리와 어깨를 맞춰 보세요.
- **작업을 방해하지 않습니다.** 키보드 포커스를 가져가지 않아 입력을 계속할 수 있고, 전체 화면 앱 위에도 나타납니다.
- **평소에는 카메라가 꺼져 있습니다.** 거울이 나타나기 직전에만 켜집니다.
- **무료 오픈 소스입니다.** 가입도 광고도 없습니다.

## 설치

macOS 13(Ventura) 이상의 Intel 또는 Apple Silicon Mac에서 사용할 수 있습니다. Windows 버전은 아직 없습니다.

1. [최신 릴리스](https://github.com/newbieJanghan/mirror-therapy/releases/latest)에서 `.dmg` 파일을 받습니다.
2. 파일을 열고 **Mirror Therapy**를 **응용 프로그램** 폴더로 드래그합니다.
3. 앱을 엽니다. 처음에는 macOS가 실행을 막습니다. 아래 안내를 따라 주세요.
4. 카메라 접근을 묻는 창이 뜨면 허용합니다.

### 경고가 뜨는 이유

Apple은 유료 개발자 프로그램에 가입한 개발자의 앱을 검사해 인증(공증)합니다. 이 앱은 아직 공증을 받지 않아 macOS가 제작자를 확인하지 못하고 첫 실행을 막습니다. 내려받은 앱마다 한 번만 허용하면 됩니다.

**macOS 15 이상**

1. 앱을 한 번 열고, 경고 창을 닫습니다.
2. **시스템 설정 → 개인정보 보호 및 보안**에서 아래로 내려가 Mirror Therapy 관련 메시지를 찾습니다.
3. **그래도 열기**를 누르고 확인합니다.

**macOS 13, 14**

응용 프로그램 폴더에서 앱을 우클릭해 **열기**를 선택하고, 다시 **열기**를 누릅니다.

<details>
<summary>그래도 열리지 않는다면: 터미널 사용</summary>

이 앱에서만 "인터넷에서 내려받음" 표시를 지워 macOS의 확인을 건너뛰는 명령입니다.

```sh
xattr -dr com.apple.quarantine "/Applications/Mirror Therapy.app"
```

</details>

### 내려받은 파일 확인하기 (선택)

파일을 믿어도 되는지 직접 확인할 수 있습니다.

- **파일이 온전한가요?** 같은 릴리스의 `SHA256SUMS.txt`를 같은 폴더에 받은 뒤 아래 명령을 실행하세요. `OK`가 나오면 정상입니다.

  ```sh
  cd ~/Downloads && shasum -a 256 -c SHA256SUMS.txt
  ```

- **어디서 만들었나요?** 릴리스 파일은 GitHub 서버가 이 저장소의 코드로 빌드합니다. [빌드 기록](https://github.com/newbieJanghan/mirror-therapy/actions/workflows/release.yml)과 [빌드 스크립트](.github/workflows/release.yml)가 공개되어 있습니다.
- **직접 빌드하고 싶나요?** [소스에서 빌드하기](#소스에서-빌드하기)를 참고하세요.

## 사용법

앱을 실행하면 설정 창이 열립니다. 창을 닫아도 앱은 계속 실행되며, 메뉴 막대의 거울 아이콘에서 조작할 수 있습니다. Dock에는 아이콘이 나타나지 않습니다.

| 메뉴 | 기능 |
|---|---|
| **지금 거울 보기** | 거울을 바로 띄웁니다 |
| **일시정지 / 다시 시작** | 무작위 표시를 멈추거나 다시 시작합니다 |
| **설정…** | 설정 창을 엽니다 |
| **종료** | 앱을 끝냅니다 |

거울에 마우스를 올리거나 클릭하면 바로 닫힙니다. 거울을 드래그하면 그 위치에 고정되며, 모니터마다 위치를 따로 기억합니다.

<img src=".github/assets/settings-ko.png" width="320" alt="설정 화면: 언어, 표시 간격, 표시 시간, 거울 모양, 모니터, 위치, 크기, 자세 가이드, 마우스를 올리면 닫기">

Mac을 켤 때 함께 실행하려면 **시스템 설정 → 일반 → 로그인 항목**에 앱을 추가하세요. 이렇게 자동으로 실행될 때는 설정 창이 뜨지 않습니다.

## 개인정보

- 카메라는 거울이 나타나기 직전에 켜지고, 거울이 닫히면 꺼집니다. 켜져 있는지는 Mac의 카메라 표시등으로 확인할 수 있습니다.
- 영상은 화면에 보여 주기만 합니다. 녹화하거나 저장하거나 전송하지 않으며, 마이크도 쓰지 않습니다.
- 사용 통계를 수집하지 않고, 네트워크 요청을 보내지 않습니다.
- 설정은 사용 중인 Mac에만 저장됩니다.

앱은 Apple의 App Sandbox 안에서 두 가지 권한만으로 실행됩니다. 권한 목록은 [`Entitlements.plist`](src-tauri/Entitlements.plist)에서 볼 수 있습니다.

| 권한 | 이유 |
|---|---|
| 카메라 | 거울을 보여 주기 위해 필요합니다 |
| 외부 네트워크 연결 | 앱 화면을 그리는 macOS 구성 요소인 WebKit이 샌드박스에서 이 권한 없이는 비정상 종료됩니다. 앱 자체는 어디에도 연결하지 않습니다. |

## 문제 해결

<details>
<summary>거울이 나타나지 않거나 카메라 접근을 거부했어요</summary>

**시스템 설정 → 개인정보 보호 및 보안 → 카메라**에서 앱을 켠 뒤, 앱을 종료하고 다시 여세요. 목록에 앱이 없다면 아래 명령을 실행하고 **지금 거울 보기**를 누르세요. 권한을 다시 묻습니다.

```sh
tccutil reset Camera com.mirror.posture
```

</details>

<details>
<summary>메뉴 막대에 아이콘이 보이지 않아요</summary>

노치가 있는 MacBook에서는 메뉴 막대가 가득 차면 아이콘이 가려질 수 있습니다. 다른 메뉴 막대 앱을 종료해 자리를 만들어 보세요. 1.0.1 이상에서는 응용 프로그램 폴더에서 앱을 다시 열어 설정 창을 띄울 수도 있습니다.

</details>

<details>
<summary>앱을 삭제하고 싶어요</summary>

메뉴에서 **종료**를 누르고, 응용 프로그램 폴더의 앱을 휴지통으로 옮기세요. macOS는 재설치에 대비해 설정을 남겨 둡니다. 설정까지 지우려면 `~/Library/Containers`에서 `com.mirror.posture` 폴더를 삭제하세요. Finder에서는 앱 이름으로 보일 수 있습니다.

</details>

다른 문제가 있다면 [이슈를 남겨 주세요](https://github.com/newbieJanghan/mirror-therapy/issues/new/choose). 한국어로 쓰셔도 됩니다.

## 소스에서 빌드하기

[Node.js](https://nodejs.org) 22, [Rust](https://rustup.rs), Xcode Command Line Tools(`xcode-select --install`)가 필요합니다.

```sh
git clone https://github.com/newbieJanghan/mirror-therapy.git
cd mirror-therapy
npm ci
npm run tauri dev      # 실행
npm run tauri build    # src-tauri/target/release/bundle에 .app과 .dmg 생성
```

[Tauri](https://tauri.app), React, TypeScript로 만들었습니다.

## 라이선스

[MIT](LICENSE)
