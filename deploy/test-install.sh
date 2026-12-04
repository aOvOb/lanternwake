#!/usr/bin/env bash
# install-game.sh를 실제 서버 없이 시험한다. 사용법: bash deploy/test-install.sh
#
# 가짜 루트(PREFIX) 폴더를 만들고, docker와 curl은 가짜 명령으로 바꿔 끼운 뒤
# 설치를 여러 번 실행해 멱등성, 비밀값 유지, --client-id, 릴리스 3개 유지, 되돌리기를 확인한다.
# Git Bash에는 심볼릭 링크 권한이 없으므로 MSYS의 winsymlinks:lnk 방식을 쓴다.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
case $(uname -s) in MINGW* | MSYS*) export MSYS=winsymlinks:lnk ;; esac

T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FAKE=$T/root
STUBS=$T/stubs
LOG=$T/docker.log
SYSLOG=$T/system.log  # systemctl, journalctl, curl 호출 기록
mkdir -p "$FAKE/srv/stack" "$STUBS" "$T/bundles"
: > "$LOG"
: > "$SYSLOG"

pass=0
fail=0
check() { # 설명, 조건 명령...
  local msg=$1
  shift
  if "$@" > /dev/null 2>&1; then
    pass=$((pass + 1))
    echo "  ok   $msg"
  else
    fail=$((fail + 1))
    echo "  FAIL $msg"
  fi
}

# ---------------------------------------------------------------- 가짜 서버 환경
cat > "$FAKE/srv/stack/docker-compose.yml" <<'EOF'
services:
  caddy:
    image: caddy:2
    restart: unless-stopped

  yubal:
    build: ./yubal-image
    restart: unless-stopped

networks:
  tunnel:
    ipam:
      config:
        - subnet: 172.30.0.0/24
EOF
printf '{\n\tlog default {\n\t\tlevel WARN\n\t}\n}\n\naovob7.duckdns.org {\n\trespond "aovob7 home" 200\n}' > "$FAKE/srv/stack/Caddyfile"  # 끝 줄바꿈 없음

# 가짜 docker: 인자를 기록한다. ps -q game은 $T/running 파일이 있을 때만 값을 낸다.
# FAIL_VALIDATE, FAIL_RELOAD 파일이 있으면 caddy validate, caddy reload가 실패한다.
# FAIL_HEALTH 파일이 있으면 컨테이너 안 헬스 체크가, FAIL_REBUILD 파일이 있으면 rebuild-best가, FAIL_META 파일이 있으면 rebuild-meta가 실패한다.
cat > "$STUBS/docker" <<EOF
#!/usr/bin/env bash
echo "docker \$*" >> "$LOG"
case "\$*" in
  *"ps -q game"*) [ -f "$T/running" ] && echo abc123 ;;
  *"rebuild-best"*) [ -f "$T/FAIL_REBUILD" ] && { echo "rebuild failed" >&2; exit 1; } ;;
  *"rebuild-meta"*) [ -f "$T/FAIL_META" ] && { echo "meta failed" >&2; exit 1; } ;;
  *"exec -T game python -c"*) [ -f "$T/FAIL_HEALTH" ] && exit 1; echo '{"ok":true,"version":"1.0.0"}' ;;
  *"caddy validate"*) [ -f "$T/FAIL_VALIDATE" ] && { echo "bad caddyfile" >&2; exit 1; } ;;
  *"caddy reload"*) [ -f "$T/FAIL_RELOAD" ] && { echo "reload refused" >&2; exit 1; } ;;
  *"up -d"*) touch "$T/running" ;;
esac
exit 0
EOF
cat > "$STUBS/curl" <<EOF
#!/usr/bin/env bash
echo "curl \$*" >> "$SYSLOG"
echo '{"ok":true,"version":"1.0.0"}'
EOF
# 가짜 systemctl, journalctl: 호출을 기록한다. FAIL_BACKUP 파일이 있으면 systemctl start가 실패한다.
cat > "$STUBS/systemctl" <<EOF
#!/usr/bin/env bash
echo "systemctl \$*" >> "$SYSLOG"
[ -f "$T/FAIL_BACKUP" ] && { echo "Job for owl-backup.service failed" >&2; exit 1; }
exit 0
EOF
cat > "$STUBS/journalctl" <<EOF
#!/usr/bin/env bash
echo "journalctl \$*" >> "$SYSLOG"
echo "JOURNAL-LINE owl-backup: sample"
EOF
chmod +x "$STUBS/docker" "$STUBS/curl" "$STUBS/systemctl" "$STUBS/journalctl"
# Git Bash의 mv -T는 .lnk 방식 링크의 이름을 망가뜨린다. 시험에서만 링크 교체를 흉내 낸다(실서버는 GNU mv -T의 rename).
case $(uname -s) in
  MINGW* | MSYS*)
    cat > "$STUBS/mv" <<'EOS'
#!/usr/bin/env bash
if [ "${1:-}" = "-T" ] && [ -L "$2" ]; then
  target=$(readlink "$2")
  rm -f "$2" "$3"
  ln -s "$target" "$3"
else
  exec /usr/bin/mv "$@"
fi
EOS
    chmod +x "$STUBS/mv"
    ;;
esac

run() { # 묶음 폴더, 추가 인자...
  local b=$1
  shift
  PATH="$STUBS:$PATH" PREFIX="$FAKE" HEALTH_SLEEP=0 bash ${XTRACE:+-x} "$b/install-game.sh" "$@"
}

snapshot() { # 가짜 루트의 모든 파일 내용과 링크 대상
  (
    cd "$FAKE"
    find . | LC_ALL=C sort | while IFS= read -r p; do
      if [ -L "$p" ]; then
        echo "L $p -> $(readlink "$p")"
      elif [ -f "$p" ]; then
        echo "F $p $(sha256sum < "$p")"
      else
        echo "D $p"
      fi
    done
  )
}

# ---------------------------------------------------------------- 묶음 만들기
echo "[묶음]"
SKIP_RELEASE_CHECK=1 bash "$ROOT/tools/deploy.sh" > /dev/null
B0=$T/bundles/b0
mkdir "$B0"
tar -xzf "$ROOT/deploy/dist/lanternwake-game.tar.gz" -C "$B0"
check "묶음에 필요한 파일이 있다" bash -c "cd '$B0' && test -f install-game.sh && test -f VERSION && test -f static/index.html && test -f static/sw.js && test -f server/game_api.py && test -f stack/game.compose.yml && test -f stack/game.Caddyfile"
check "묶음에 게임 백업이 든 owl-backup이 있다" bash -c "cd '$B0' && test -x stack/owl-backup && grep -q 'game-data/pepper' stack/owl-backup && grep -q 'game.db' stack/owl-backup"
check "compose 블록에 컨테이너 격리 설정이 있다" bash -c "cd '$B0' && grep -q 'read_only: true' stack/game.compose.yml && grep -q 'cap_drop' stack/game.compose.yml && grep -q 'no-new-privileges' stack/game.compose.yml && grep -q 'pids_limit' stack/game.compose.yml && grep -q 'cpus:' stack/game.compose.yml"
# NO_STACK여도 owl-backup은 들어가고, 서비스와 Caddy 블록은 빠진다. 시험 뒤 기본 묶음을 다시 만든다.
NS=$T/bundles/nostack
mkdir "$NS"
SKIP_RELEASE_CHECK=1 NO_STACK=1 bash "$ROOT/tools/deploy.sh" > /dev/null
tar -xzf "$ROOT/deploy/dist/lanternwake-game.tar.gz" -C "$NS"
check "NO_STACK 묶음에도 owl-backup이 있고 compose, Caddy 블록은 없다" bash -c "cd '$NS' && test -f stack/owl-backup && test ! -e stack/game.compose.yml && test ! -e stack/game.Caddyfile"
SKIP_RELEASE_CHECK=1 bash "$ROOT/tools/deploy.sh" > /dev/null
VER=$(tr -d '\r\n' < "$B0/VERSION")

make_bundle() { # 이름, 버전, 정적 파일에 더할 내용(비면 그대로)
  local d=$T/bundles/$1
  cp -a "$B0" "$d"
  printf '%s\n' "$2" > "$d/VERSION"
  if [ -n "$3" ]; then printf '%s\n' "$3" > "$d/static/extra.txt"; fi
  (cd "$d/static" && find . -type f | LC_ALL=C sort | xargs sha256sum) | sha256sum | cut -d' ' -f1 > "$d/static.sha256"
}

# ---------------------------------------------------------------- 1회차
echo "[1회차 설치]"
run "$B0" > "$T/run1.out" || { cat "$T/run1.out"; exit 1; }
S=$FAKE/srv/stack
W=$FAKE/srv/owl-web/game
check "pepper가 32바이트로 생겼다" test "$(wc -c < "$S/game-data/pepper")" -eq 32
check "game.env에 자리표시 ID가 들어갔다" grep -qx 'GOOGLE_CLIENT_ID=not-set-yet' "$S/game.env"
check "current가 releases/$VER 를 가리킨다" test "$(readlink "$W/current")" = "releases/$VER"
check "릴리스에 index.html이 있다" test -f "$W/releases/$VER/index.html"
check "서버 코드가 놓였다" test -f "$S/game/game_api.py" -a -f "$S/game/bounds.json"
check "install-game.sh가 복사됐다" test -f "$S/game/install-game.sh"
check "compose에 game이 한 번 들어갔다" test "$(grep -c '^  game:' "$S/docker-compose.yml")" -eq 1
check "compose의 기존 서비스와 networks가 남았다" bash -c "grep -q '^  yubal:' '$S/docker-compose.yml' && grep -q '^networks:' '$S/docker-compose.yml' && grep -q 'subnet: 172.30.0.0/24' '$S/docker-compose.yml'"
check "game 블록이 networks 앞에 있다" bash -c "[ \$(grep -n '^  game:' '$S/docker-compose.yml' | cut -d: -f1) -lt \$(grep -n '^networks:' '$S/docker-compose.yml' | cut -d: -f1) ]"
check "Caddyfile에 game 사이트가 한 번 들어갔다" test "$(grep -c '^game\.aovob7\.duckdns\.org {' "$S/Caddyfile")" -eq 1
check "Caddyfile의 기존 사이트가 남았다" grep -q 'respond "aovob7 home" 200' "$S/Caddyfile"
check "원본 백업이 있다" bash -c "ls '$S'/backup-game/*/docker-compose.yml '$S'/backup-game/*/Caddyfile"
check "caddy validate 후 reload를 불렀다" bash -c "grep -n 'caddy validate' '$LOG' | head -1 | cut -d: -f1 | xargs -I{} sh -c 'tail -n +{} \"$LOG\" | grep -q \"caddy reload\"'"
check "up -d game을 불렀다" grep -q 'up -d game' "$LOG"
check "owl-backup이 /usr/local/sbin 에 실행 가능하게 설치됐다" bash -c "test -x '$FAKE/usr/local/sbin/owl-backup' && grep -q 'game.db' '$FAKE/usr/local/sbin/owl-backup'"
check "systemctl start owl-backup을 불렀다" grep -qx 'systemctl start owl-backup' "$SYSLOG"
check "journalctl -u owl-backup -n 30 --no-pager 출력이 맨 끝에 있다" bash -c "tail -n 1 '$T/run1.out' | grep -q 'JOURNAL-LINE' && grep -qx 'journalctl -u owl-backup -n 30 --no-pager' '$SYSLOG'"
check "헬스 체크는 --resolve 로 127.0.0.1에 접속한다" grep -q -e '--resolve game.aovob7.duckdns.org:443:127.0.0.1 https://game.aovob7.duckdns.org/api/health' "$SYSLOG"
check "임시 파일이 남지 않았다" bash -c "! ls '$S'/Caddyfile.* '$S'/docker-compose.yml.new '$S'/game.env.* 2> /dev/null"
check "다른 서비스를 건드리는 명령이 없다(down, stop, rm, restart caddy)" bash -c "! grep -E 'compose.* (down|stop|rm|kill)( |$)|restart caddy|up -d$' '$LOG'"

PEPPER1=$(sha256sum < "$S/game-data/pepper")
SNAP1=$(snapshot)
cp -a "$FAKE/usr/local/sbin/owl-backup" "$T/owl-backup.first"

# ---------------------------------------------------------------- 2회차(멱등)
echo "[2회차 같은 묶음 다시 실행]"
sleep 1
: > "$LOG"
run "$B0" > "$T/run2.out"
SNAP2=$(snapshot)
check "스냅샷이 비어 있지 않다" test "$(echo "$SNAP1" | wc -l)" -gt 20
check "파일 트리와 내용이 1회차와 같다" test "$SNAP1" = "$SNAP2"
check "pepper가 그대로다" test "$PEPPER1" = "$(sha256sum < "$S/game-data/pepper")"
check "2회차에는 compose, Caddyfile을 다시 바꾸지 않았다" bash -c "! grep -q 'compose에 game 서비스를 덧붙' '$T/run2.out' && ! grep -q 'Caddyfile에 .* 사이트를 덧붙' '$T/run2.out'"
check "2회차에도 owl-backup은 같은 내용이다" cmp -s "$T/owl-backup.first" "$FAKE/usr/local/sbin/owl-backup"
check "2회차에는 owl-backup을 다시 설치하지 않았다" grep -q 'owl-backup 변경 없음' "$T/run2.out"
check "2회차에는 컨테이너를 다시 만들지 않았다" bash -c "! grep -q 'force-recreate\|restart game' '$LOG'"

# ---------------------------------------------------------------- --client-id
echo "[--client-id]"
: > "$LOG"
run "$B0" --client-id abc123-x.apps.googleusercontent.com > "$T/run3.out"
check "game.env의 ID가 바뀌었다" grep -qx 'GOOGLE_CLIENT_ID=abc123-x.apps.googleusercontent.com' "$S/game.env"
check "컨테이너를 다시 만들었다" grep -q 'up -d --force-recreate game' "$LOG"
check "pepper가 그대로다" test "$PEPPER1" = "$(sha256sum < "$S/game-data/pepper")"
check "정적 링크는 그대로다" test "$(readlink "$W/current")" = "releases/$VER"
run "$B0" > "$T/run4.out"
check "인자 없이 다시 실행해도 ID가 유지된다" grep -qx 'GOOGLE_CLIENT_ID=abc123-x.apps.googleusercontent.com' "$S/game.env"
check "형식이 틀린 ID는 거부한다" bash -c "! PATH='$STUBS:$PATH' PREFIX='$FAKE' bash '$B0/install-game.sh' --client-id 'bad id' > /dev/null 2>&1"
: > "$LOG"
run "$S/game" --client-id second-id.apps.googleusercontent.com > "$T/run5.out"
check "묶음 없이(--client-id만) 값을 바꿀 수 있다" grep -qx 'GOOGLE_CLIENT_ID=second-id.apps.googleusercontent.com' "$S/game.env"
check "묶음 없이 인자도 없으면 거부한다" bash -c "! PATH='$STUBS:$PATH' PREFIX='$FAKE' bash '$S/game/install-game.sh' > /dev/null 2>&1"
check "묶음 없는 모드는 Caddy를 건드리지 않는다" bash -c "! grep -q 'caddy' '$LOG'"

# ---------------------------------------------------------------- 릴리스 교체와 3개 유지
echo "[릴리스 교체]"
for i in 1 2 3 4; do
  sleep 1
  make_bundle "r$i" "9.0.$i" "내용 $i"
  run "$T/bundles/r$i" > /dev/null
done
check "current가 최신(9.0.4)을 가리킨다" test "$(readlink "$W/current")" = "releases/9.0.4"
check "릴리스는 3개만 남았다" test "$(ls -1 "$W/releases" | wc -l)" -eq 3
check "가장 오래된 것이 지워졌다" test ! -e "$W/releases/$VER"
check "최근 3개가 남았다" bash -c "ls '$W/releases' | tr '\n' ' ' | grep -q '9.0.2 9.0.3 9.0.4'"
check "pepper가 그대로다" test "$PEPPER1" = "$(sha256sum < "$S/game-data/pepper")"

echo "[같은 버전 이름, 다른 내용]"
sleep 1
make_bundle same 9.0.4 "다른 내용"
run "$T/bundles/same" > /dev/null
cur=$(readlink "$W/current")
check "덮어쓰지 않고 해시가 붙은 새 폴더로 간다" bash -c "[ '$cur' != 'releases/9.0.4' ] && [ -f '$W/$cur/extra.txt' ] && [ \"\$(cat '$W/releases/9.0.4/extra.txt')\" = '내용 4' ]"

# ---------------------------------------------------------------- 실패 시 되돌리기
echo "[Caddyfile 검사 실패]"
cat > "$FAKE/srv/stack/Caddyfile" <<'EOF'
aovob7.duckdns.org {
	respond "aovob7 home" 200
}
EOF
BEFORE=$(sha256sum < "$S/Caddyfile")
touch "$T/FAIL_VALIDATE"
set +e
run "$B0" > "$T/run6.out" 2>&1
rc=$?
set -e
rm -f "$T/FAIL_VALIDATE"
check "검사 실패면 종료 코드가 0이 아니다" test "$rc" -ne 0
check "Caddyfile이 원래 내용으로 돌아갔다" test "$BEFORE" = "$(sha256sum < "$S/Caddyfile")"
run "$B0" > /dev/null
check "검사가 통과하면 다음 실행에서 붙는다" grep -q '^game\.aovob7\.duckdns\.org {' "$S/Caddyfile"

echo "[Caddy reload 실패]"
cat > "$FAKE/srv/stack/Caddyfile" <<'EOF'
aovob7.duckdns.org {
	respond "aovob7 home" 200
}
EOF
BEFORE=$(sha256sum < "$S/Caddyfile")
touch "$T/FAIL_RELOAD"
set +e
run "$B0" > "$T/run7.out" 2>&1
rc=$?
set -e
rm -f "$T/FAIL_RELOAD"
check "reload 실패면 종료 코드가 0이 아니다" test "$rc" -ne 0
check "reload 실패 시 Caddyfile이 원래 내용으로 돌아갔다" test "$BEFORE" = "$(sha256sum < "$S/Caddyfile")"
check "reload 실패 메시지가 나온다" grep -q 'Caddy reload 실패, Caddyfile을 원래 내용으로 되돌렸습니다' "$T/run7.out"
check "reload 실패 뒤에도 임시 파일이 남지 않았다" bash -c "! ls '$S'/Caddyfile.* 2> /dev/null"
run "$B0" > /dev/null
check "reload가 통과하면 다음 실행에서 붙는다" grep -q '^game\.aovob7\.duckdns\.org {' "$S/Caddyfile"

echo "[백업 실패는 설치 실패가 아니다]"
: > "$SYSLOG"
touch "$T/FAIL_BACKUP"
set +e
run "$B0" > "$T/run8.out" 2>&1
rc=$?
set -e
rm -f "$T/FAIL_BACKUP"
check "systemctl start가 실패해도 종료 코드는 0이다" test "$rc" -eq 0
check "경고가 나온다" grep -q '경고: systemctl start owl-backup 실패' "$T/run8.out"
check "실패해도 journal을 맨 끝에 출력한다" bash -c "tail -n 1 '$T/run8.out' | grep -q 'JOURNAL-LINE'"
check "실패해도 헬스 체크까지 끝났다" grep -q '응답: ' "$T/run8.out"

echo "[HEALTH_URL을 덮어쓰면 --resolve를 쓰지 않는다]"
: > "$SYSLOG"
PATH="$STUBS:$PATH" PREFIX="$FAKE" HEALTH_SLEEP=0 HEALTH_URL=http://localhost:9/api/health bash "$B0/install-game.sh" > "$T/run9.out"
check "curl 인자에 --resolve 가 없다" bash -c "grep -q 'curl .*http://localhost:9/api/health' '$SYSLOG' && ! grep -q -e '--resolve' '$SYSLOG'"

echo "[묶음에 owl-backup이 없으면 경고만 한다]"
make_bundle nobk 9.1.0 ""
rm -f "$T/bundles/nobk/stack/owl-backup"
set +e
run "$T/bundles/nobk" > "$T/run10.out" 2>&1
rc=$?
set -e
check "owl-backup이 없어도 설치는 끝난다" test "$rc" -eq 0
check "경고가 나온다" grep -q '묶음에 owl-backup이 없어' "$T/run10.out"

# ---------------------------------------------------------------- 서버 갱신 순서(백업, 서버, 헬스 체크, 정적 파일)
echo "[서버 코드가 바뀌면 백업, 서버 갱신, 헬스 체크 뒤에 정적 파일을 바꾼다]"
BK=$S/backups
PY=python3
python3 -c 'import sqlite3' 2> /dev/null || PY=python
"$PY" -c '
import sqlite3, sys
c = sqlite3.connect(sys.argv[1])
c.execute("PRAGMA journal_mode=WAL")
c.execute("CREATE TABLE users(id INTEGER PRIMARY KEY, nickname TEXT)")
c.execute("INSERT INTO users(nickname) VALUES(?)", ("real-row",))
c.commit()
c.close()
' "$S/game-data/game.db"
check "시험용 game.db가 있다" test -s "$S/game-data/game.db"

new_server_bundle() { # 이름, 버전
  make_bundle "$1" "$2" "서버 변경 $2"
  printf '\n# test change %s\n' "$2" >> "$T/bundles/$1/server/game_api.py"
}
firstline() { grep -n -e "$1" "$2" | head -1 | cut -d: -f1; }

sleep 1
new_server_bundle sv1 9.2.0
: > "$LOG"
: > "$SYSLOG"
run "$T/bundles/sv1" > "$T/run11.out" 2>&1 || { cat "$T/run11.out"; exit 1; }
check "갱신 전에 game.db 안전 사본이 backups/ 에 남았다" bash -c "ls '$BK'/game-*.db"
# 윈도우 python은 /tmp 경로를 몰라서 backups 폴더 안에서 상대 경로로 연다.
check "사본에 실제 행이 들어 있다" bash -c "cd '$BK' && '$PY' -c \"
import sqlite3, glob
c = sqlite3.connect(glob.glob('game-*.db')[0])
assert c.execute('select nickname from users').fetchone()[0] == 'real-row'\""
check "옛 서버 코드 사본이 남았다" bash -c "ls '$BK'/game-code-*/game_api.py"
check "owl-backup을 서버 갱신 전에 한 번만 실행했다" bash -c "[ \$(grep -c '^systemctl start owl-backup' '$SYSLOG') -eq 1 ] && grep -q 'owl-backup은 서버 갱신 전에 실행했습니다' '$T/run11.out'"
a=$(firstline 'game.db 사본:' "$T/run11.out")
b=$(firstline '^game_api.py 갱신$' "$T/run11.out")
c=$(firstline '서버 헬스 체크' "$T/run11.out")
d=$(firstline '== rebuild-best' "$T/run11.out")
e=$(firstline 'current -> releases/9.2.0' "$T/run11.out")
check "출력 순서: 사본, 서버 코드 갱신, 서버 헬스 체크, rebuild-best, 정적 파일 교체" test "${a:-99}" -lt "${b:-0}" -a "${b:-99}" -lt "${c:-0}" -a "${c:-99}" -lt "${d:-0}" -a "${d:-99}" -lt "${e:-0}"
check "컨테이너를 재시작했다" grep -q 'restart game' "$LOG"
check "rebuild-best를 한 번 실행했다" test "$(grep -c 'rebuild-best' "$LOG")" -eq 1
check "rebuild-meta를 한 번 실행했다" test "$(grep -c 'rebuild-meta' "$LOG")" -eq 1
f=$(firstline '== rebuild-meta' "$T/run11.out")
check "출력 순서: rebuild-best, rebuild-meta, 정적 파일 교체" test "${d:-99}" -lt "${f:-0}" -a "${f:-99}" -lt "${e:-0}"
check "정적 링크가 새 버전이다" test "$(readlink "$W/current")" = "releases/9.2.0"
check "서버 코드가 새 것이다" grep -q 'test change 9.2.0' "$S/game/game_api.py"
check "game.db 원본이 그대로 있다" test -s "$S/game-data/game.db"
check "다른 서비스를 건드리는 명령이 없다" bash -c "! grep -E 'compose.* (down|rm|kill)( |$)|restart caddy|stop (caddy|yubal)' '$LOG'"

echo "[서버 변경 없이 정적만 바뀌면 백업, 재시작, rebuild-best 없이 링크만 교체한다]"
sleep 1
make_bundle st1 9.2.1 "정적만"
cp -a "$S/game/game_api.py" "$T/bundles/st1/server/game_api.py"
cp -a "$S/game/bounds.json" "$T/bundles/st1/server/bounds.json"
rm -rf "$BK"
: > "$LOG"
run "$T/bundles/st1" > "$T/run12.out" 2>&1
check "정적 링크가 바뀌었다" test "$(readlink "$W/current")" = "releases/9.2.1"
check "backups/ 를 새로 만들지 않았다" test ! -e "$BK"
check "재시작과 rebuild-best, rebuild-meta가 없다" bash -c "! grep -E 'restart game|rebuild-best|rebuild-meta' '$LOG'"

echo "[헬스 체크 실패면 정적 링크를 바꾸지 않고 되돌리는 방법을 출력한다]"
sleep 1
new_server_bundle sv2 9.3.0
touch "$T/FAIL_HEALTH"
set +e
run "$T/bundles/sv2" > "$T/run13.out" 2>&1
rc=$?
set -e
rm -f "$T/FAIL_HEALTH"
check "종료 코드가 0이 아니다" test "$rc" -ne 0
check "정적 링크는 그대로다" test "$(readlink "$W/current")" = "releases/9.2.1"
check "9.3.0 릴리스 폴더를 만들지 않았다" test ! -e "$W/releases/9.3.0"
check "되돌리는 방법에 백업 파일 경로와 명령이 있다" bash -c "bk=\$(ls '$BK'/game-*.db | head -1) && grep -qF \"\$bk\" '$T/run13.out' && grep -q 'stop game' '$T/run13.out' && grep -q 'up -d game' '$T/run13.out'"
check "되돌리는 방법에 옛 코드 복사가 있다" grep -q 'game-code-' "$T/run13.out"
run "$T/bundles/sv2" > "$T/run14.out" 2>&1
check "원인을 고친 뒤 다시 실행하면 정적 링크가 바뀐다" test "$(readlink "$W/current")" = "releases/9.3.0"

echo "[갱신 전 owl-backup이 실패하면 서버도 정적 파일도 바꾸지 않는다]"
sleep 1
new_server_bundle sv3 9.4.0
CODE_BEFORE=$(sha256sum < "$S/game/game_api.py")
NBK=$(ls "$BK"/game-*.db | wc -l)
touch "$T/FAIL_BACKUP"
set +e
run "$T/bundles/sv3" > "$T/run15.out" 2>&1
rc=$?
set -e
rm -f "$T/FAIL_BACKUP"
check "종료 코드가 0이 아니다" test "$rc" -ne 0
check "서버 코드가 그대로다" test "$CODE_BEFORE" = "$(sha256sum < "$S/game/game_api.py")"
check "정적 링크가 그대로다" test "$(readlink "$W/current")" = "releases/9.3.0"
check "오류 메시지에 owl-backup 실패가 나온다" grep -q 'owl-backup 실행에 실패했습니다' "$T/run15.out"
check "DB 사본은 새로 만들지 않았다" test "$(ls "$BK"/game-*.db | wc -l)" -eq "$NBK"

echo "[rebuild-best가 실패해도 설치는 계속된다]"
sleep 1
new_server_bundle sv4 9.5.0
touch "$T/FAIL_REBUILD"
set +e
run "$T/bundles/sv4" > "$T/run16.out" 2>&1
rc=$?
set -e
rm -f "$T/FAIL_REBUILD"
check "종료 코드가 0이다" test "$rc" -eq 0
check "정적 링크가 바뀌었다" test "$(readlink "$W/current")" = "releases/9.5.0"
check "경고가 나온다" grep -q '경고: rebuild-best 실패' "$T/run16.out"

echo "[rebuild-meta가 실패하면 정적 파일을 바꾸지 않고 되돌리는 방법을 출력하며 멈춘다]"
sleep 1
new_server_bundle sv5 9.6.0
touch "$T/FAIL_META"
set +e
run "$T/bundles/sv5" > "$T/run17.out" 2>&1
rc=$?
set -e
rm -f "$T/FAIL_META"
check "종료 코드가 0이 아니다" test "$rc" -ne 0
check "정적 링크가 그대로다" test "$(readlink "$W/current")" = "releases/9.5.0"
check "새 릴리스 폴더가 없다" test ! -e "$W/releases/9.6.0"
check "되돌리는 방법이 나온다" grep -q '서버를 이전 상태로 되돌리려면' "$T/run17.out"
check "중단 이유가 나온다" grep -q '정적 파일은 바꾸지 않고 멈춥니다' "$T/run17.out"

echo
echo "통과 $pass, 실패 $fail"
[ "$fail" = 0 ]
