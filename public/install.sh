#!/bin/bash
# curl -fsSL https://1tuz.github.io/SlaveCalculator/install.sh | /bin/bash
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
umask 077

fail() {
  printf 'Ошибка: %s\n' "$*" >&2
  exit 1
}

cleanup() {
  local status=$?
  trap - EXIT
  trap '' HUP INT TERM
  set +e
  if [[ -d "$backup" && ! -e "$target" && ! -L "$target" ]]; then
    mv "$backup" "$target"
  fi
  if [[ -d "$backup" ]]; then
    printf 'Предыдущая версия сохранена в %s\n' "$backup" >&2
  fi
  if [[ -d "$volume" ]]; then
    hdiutil detach "$volume" >/dev/null 2>&1 || true
    # Never recursively remove a mount point, even when detach fails.
    rmdir "$volume" 2>/dev/null || true
  fi
  rm -f "$work/$asset" "$work/SHA256SUMS"
  rm -rf "$staged"
  rmdir "$work" 2>/dev/null || printf 'Проверьте оставшиеся файлы в %s\n' "$work" >&2
  exit "$status"
}

download() {
  curl -q --fail --silent --show-error --location --retry 3 \
    --proto '=https' --proto-redir '=https' --output "$work/$1" "$base/$1"
}

bundle_id() {
  /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Contents/Info.plist"
}

main() {
  [[ $(uname -s) == Darwin ]] || fail 'Установщик предназначен для macOS.'
  [[ $EUID -ne 0 ]] || fail 'Запустите установщик без sudo.'
  case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64)
      arch=x64
      # Terminal itself may be running under Rosetta.
      if [[ $(sysctl -n hw.optional.arm64 2>/dev/null || true) == 1 ]]; then arch=arm64; fi
      ;;
    *) fail 'Поддерживаются только Mac с Apple Silicon или Intel x86_64.' ;;
  esac

  base=https://github.com/1tuz/SlaveCalculator/releases/latest/download
  asset="Dometrika-macos-$arch.dmg"
  apps="${HOME:?}/Applications"
  target="$apps/Dometrika.app"
  work="$apps/.dometrika-install"
  volume="$work/volume"
  staged="$work/Dometrika.app"
  backup="$work/previous.app"
  mkdir -p "$apps"
  mkdir "$work" || fail "Установка уже идёт или осталась папка $work. Проверьте её содержимое."
  trap cleanup EXIT
  trap 'exit 1' HUP INT TERM

  printf 'Загрузка %s…\n' "$asset"
  download SHA256SUMS
  download "$asset"
  expected=$(awk -v name="$asset" '$2 == name || $2 == "*" name {print tolower($1)}' "$work/SHA256SUMS")
  [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || fail 'Не найдена однозначная контрольная сумма для этой сборки.'
  actual=$(shasum -a 256 "$work/$asset" | awk '{print $1}')
  [[ "$actual" == "$expected" ]] || fail 'SHA-256 не совпадает. Запустите установку повторно.'

  mkdir "$volume"
  hdiutil attach -readonly -nobrowse -mountpoint "$volume" "$work/$asset" </dev/null >/dev/null
  source_app="$volume/Dometrika.app"
  [[ -d "$source_app" && ! -L "$source_app" ]] || fail 'В образе не найдено Dometrika.app.'
  ditto "$source_app" "$staged"
  id=$(bundle_id "$staged")
  [[ "$id" == io.github.1tuz.dometrika ]] || fail 'Не удалось определить идентификатор приложения.'
  hdiutil detach "$volume" >/dev/null
  rmdir "$volume" 2>/dev/null || true

  [[ ! -L "$target" ]] || fail "На месте приложения находится символическая ссылка: $target"
  if [[ -e "$target" ]]; then
    [[ -d "$target" && $(bundle_id "$target") == "$id" ]] || fail "В $target находится другое приложение."
    if pgrep -if '/Dometrika\.app/Contents/MacOS/' >/dev/null; then
      fail 'Закройте Дометрику и повторите установку.'
    fi
    mv "$target" "$backup"
  fi
  mv "$staged" "$target"
  rm -rf "$backup"
  printf 'Готово. Для запуска выполните команду: open "$HOME/Applications/Dometrika.app"\n'
}

main "$@"
