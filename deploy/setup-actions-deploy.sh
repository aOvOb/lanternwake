#!/bin/bash
# GitHub Actions 배포를 서버에 한 번만 설정한다. 서버에서 sudo로 실행한다. 여러 번 실행해도 안전하다.
#
#   sudo bash setup-actions-deploy.sh <배포 키의 ssh-ed25519 공개키 본문(AAAA...)>
#
# 하는 일:
#   1. 같은 폴더의 lanternwake-deploy 를 /usr/local/sbin/lanternwake-deploy 에 둔다(root 소유, 755)
#   2. ubuntu 계정 authorized_keys 에 배포 키를 restrict, command= 로 묶어 넣는다.
#      이 키로 접속하면 셸 없이 lanternwake-deploy <태그> 만 실행된다. 같은 이름(lanternwake-actions)의 옛 줄은 지운다.
# 관리자 키(oci-owl.key)와 다른 OwL 서비스는 건드리지 않는다.
set -euo pipefail

KEY=${1:-}
[[ $KEY =~ ^AAAAC3NzaC1lZDI1NTE5[A-Za-z0-9+/=]{20,}$ ]] || { echo "ssh-ed25519 공개키 본문(AAAAC3Nz...)을 인자로 주세요." >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { echo "sudo로 실행하세요." >&2; exit 2; }

HERE=$(cd "$(dirname "$0")" && pwd)
USER_NAME=ubuntu
HOME_DIR=$(getent passwd "$USER_NAME" | cut -d: -f6)
[ -n "$HOME_DIR" ] || { echo "$USER_NAME 계정이 없습니다." >&2; exit 2; }

install -o root -g root -m 755 "$HERE/lanternwake-deploy" /usr/local/sbin/lanternwake-deploy
echo "설치: /usr/local/sbin/lanternwake-deploy"

# ubuntu 계정이 암호 없이 sudo 할 수 있어야 command= 의 sudo -n 이 동작한다(OCI 기본값)
sudo -n -u "$USER_NAME" sudo -n true 2>/dev/null || { echo "$USER_NAME 계정에 암호 없는 sudo가 없습니다." >&2; exit 2; }

AK="$HOME_DIR/.ssh/authorized_keys"
install -o "$USER_NAME" -g "$USER_NAME" -m 700 -d "$HOME_DIR/.ssh"
touch "$AK"
cp -p "$AK" "$AK.bak-$(date +%Y%m%d%H%M%S)"
# sudo는 환경 변수를 지우므로 보낸 명령(SSH_ORIGINAL_COMMAND)은 인자 하나로 넘긴다. 큰따옴표 안의 변수 확장은
# 내용을 다시 해석하지 않으므로 그 문자열이 명령으로 실행되지 않고, 래퍼가 태그 형식만 받는다.
# shellcheck disable=SC2016
LINE='restrict,command="sudo -n /usr/local/sbin/lanternwake-deploy \"$SSH_ORIGINAL_COMMAND\"" ssh-ed25519 '"$KEY"' lanternwake-actions'
{ grep -v ' lanternwake-actions$' "$AK" || true; echo "$LINE"; } > "$AK.new"
chown "$USER_NAME:$USER_NAME" "$AK.new"
chmod 600 "$AK.new"
mv "$AK.new" "$AK"
echo "authorized_keys에 배포 키를 넣었습니다(셸 없음, lanternwake-deploy만 실행)."
echo "기존 키 줄 수: $(grep -vc ' lanternwake-actions$' "$AK" || true), 배포 키 줄 수: $(grep -c ' lanternwake-actions$' "$AK")"
