// 도감 데이터(DESIGN-140-CODEX.md 1~3장, 6.2, DESIGN-160-RELICS.md 5.5). 항목 79개, 구획 6개, 세계관 개요.
// 이름, 색, 수치는 게임 데이터(LW.WEAPON_BY_ID, LW.PASSIVE_BY_ID, LW.EVOLUTIONS, LW.ENEMIES, LW.CHAR_BY_ID)에서 읽는다.
// 여기에는 참조 id, 비트 번호, 이야기 문구, 조건 문구만 둔다. 비트 번호는 바꾸지 않는다(뒤에 더하기만 한다).
// 항목 필드:
//   id 항목 id(묶음 이름_참조 id), sec 구획 번호(SECTIONS 순서), group 묶음 id, ref 게임 데이터의 id(수첩은 번호 문자열)
//   bit 해제 비트. 진화는 조합 공개, 보스는 만남, 등불지기는 그 등불지기로 새벽을 맞은 비트(해금 자체는 저장하지 않고 계산한다)
//   bit2 진화는 달성, 보스는 처치. 없으면 -1
//   text 열리면 보이는 문구, text2 둘째 문구(보스 처치, 등불지기 새벽), text2Lock 둘째 문구가 잠겼을 때 문구
//   hint 진화의 실마리(단계 1), effect 진화의 효과 한 줄(단계 3), cond 잠겼을 때 보이는 조건 문구, title 수첩 제목, name 등불과 길의 이름(게임 데이터에 이름이 없는 항목)
//   inRun 참이면 판 중에 열릴 때 도감 알림을 띄운다(수첩)
// 한 문구는 3문장 이하, 120자 이하다(tools/test-codex.js가 고정한다).
(function () {
  const SECTIONS = [
    { id: 'combo', name: '조합' },
    { id: 'gear', name: '장비' },
    { id: 'relic', name: '유물' },
    { id: 'shadow', name: '그림자' },
    { id: 'lantern', name: '등불' },
    { id: 'notes', name: '수첩' }
  ];

  // 묶음. 화면의 묶음 제목 줄에 쓴다.
  const GROUPS = [
    { id: 'evo', name: '진화', sec: 0 },
    { id: 'weapon', name: '무기', sec: 1 },
    { id: 'passive', name: '패시브', sec: 1 },
    { id: 'relic', name: '유물', sec: 2 },
    { id: 'enemy', name: '적', sec: 3 },
    { id: 'boss', name: '보스', sec: 3 },
    { id: 'char', name: '등불지기', sec: 4 },
    { id: 'road', name: '등불과 길', sec: 4 },
    { id: 'note', name: '이야기 조각', sec: 5 }
  ];

  const WORLD = [
    '잿빛 습지에는 해가 뜨지 않는다. 해가 재 구름 뒤로 숨은 뒤로, 밤눈이 밝은 올빼미들이 마지막 등불을 돌아가며 지켜 왔다. 이들을 등불지기라고 부른다.',
    '밤의 그림자는 빛을 싫어하면서도 빛에 끌려 모여든다. 등불이 한 밤을 끝까지 타면 습지에 잠깐 새벽이 온다. 등불지기는 그 새벽을 조금씩 길게 만들려고 오늘도 불을 든다.'
  ];

  function E(id, sec, group, ref, bit, f) {
    const e = { id: id, sec: sec, group: group, ref: ref, bit: bit, bit2: -1 };
    for (const k in f) e[k] = f[k];
    return e;
  }

  const ENTRIES = [
    // 조합(진화 8). 비트: 공개 18~25, 달성 26~33
    E('evo_sunlance', 0, 'evo', 'sunlance', 18, { bit2: 26,
      hint: '화살은 더 빨리 쏘고 싶어 한다. 째깍이는 것이 곁에 있으면 좋겠다.',
      text: '불씨가 태엽의 박자를 얻어 햇살이 되었다. 습지에 잊힌 한낮이 화살로 쏟아진다.',
      effect: '화살 6발. 세 번째 연사마다 8방향으로 퍼진다' }),
    E('evo_lanternring', 0, 'evo', 'lanternring', 19, { bit2: 27,
      hint: '맴도는 등불은 꺼지는 때를 미루고 싶어 한다. 시간을 재는 것이 필요하다.',
      text: '모래시계가 멈추자 등롱도 꺼지기를 잊었다. 금빛 고리가 쉬지 않고 돈다.',
      effect: '등불 6개가 꺼지지 않고 계속 돈다' }),
    E('evo_sanctuary', 0, 'evo', 'sanctuary', 20, { bit2: 28,
      hint: '고리는 따뜻하게 뛰는 것을 감싸고 싶어 한다.',
      text: '심장의 온기가 고리에 스몄다. 안에 선 등불지기는 숨을 고르고, 그림자는 발이 무거워진다.',
      effect: '고리 안의 적이 느려지고, 적을 벨 때 불이 조금씩 되살아난다' }),
    E('evo_halfmoon', 0, 'evo', 'halfmoon', 21, { bit2: 29,
      hint: '낫은 더 묵직한 손목을 기다린다.',
      text: '무쇠의 힘으로 낫이 한 바퀴를 다 돈다. 지나간 자리에는 얼음이 반달처럼 남는다.',
      effect: '둘레를 한 바퀴 베고 맞은 적을 잠깐 얼린다. 보스는 얼지 않는다' }),
    E('evo_stormtower', 0, 'evo', 'stormtower', 22, { bit2: 30,
      hint: '종은 더 넓은 하늘을 보고 싶어 한다. 크게 보여 주는 것이 필요하다.',
      text: '돋보기로 본 하늘은 넓었다. 종소리 하나에 번개가 줄지어 내려와 그림자에서 그림자로 건너뛴다.',
      effect: '낙뢰 7번. 맞은 자리에서 가까운 적 2마리에게 번개가 번진다' }),
    E('evo_bladestorm', 0, 'evo', 'bladestorm', 23, { bit2: 31,
      hint: '원반은 바람을 타고 싶어 한다. 가벼운 깃 하나면 된다.',
      text: '원반이 바람을 탔다. 여럿이 소용돌이로 겹쳐 습지를 쓸고 지나간다.',
      effect: '원반 6개가 가까운 적 쪽으로 휘며 오래 난다' }),
    E('evo_gluttonswamp', 0, 'evo', 'gluttonswamp', 24, { bit2: 32,
      hint: '안개는 흩어지기만 한다. 끌어당기는 것이 곁에 있어야 한다.',
      text: '자석이 안개를 붙들었다. 늪은 가까운 그림자를 끌어당겨 놓아주지 않는다.',
      effect: '늪 4개가 보스를 뺀 적을 안쪽으로 끌어당긴다' }),
    E('evo_burstgarden', 0, 'evo', 'burstgarden', 25, { bit2: 33,
      hint: '씨앗은 다 자랄 때까지 숨을 곳이 필요하다. 단단한 것이 좋다.',
      text: '껍질 속에서 씨앗이 다 자랐다. 한 번 터진 자리에 작은 불꽃이 꽃처럼 다시 핀다.',
      effect: '큰 폭발마다 둘레에 작은 폭발 3개가 함께 터진다' }),

    // 장비(무기 8). 비트 0~7
    E('weapon_ember', 1, 'weapon', 'ember', 0, { cond: '이 무기를 얻으면 열린다',
      text: '등불에서 떼어 낸 작은 불씨를 화살처럼 쏜다. 등불지기가 가장 먼저 배우는 빛이다.' }),
    E('weapon_orbit', 1, 'weapon', 'orbit', 1, { cond: '이 무기를 얻으면 열린다',
      text: '작은 등롱이 몸 둘레를 돈다. 가까이 온 그림자는 불빛에 데어 물러난다.' }),
    E('weapon_halo', 1, 'weapon', 'halo', 2, { cond: '이 무기를 얻으면 열린다',
      text: '발밑에 은은한 빛의 고리를 두른다. 약하지만 쉬지 않는다.' }),
    E('weapon_scythe', 1, 'weapon', 'scythe', 3, { cond: '이 무기를 얻으면 열린다',
      text: '북쪽 서리로 벼린 낫. 앞을 크게 휘둘러 여럿을 한꺼번에 벤다.' }),
    E('weapon_bell', 1, 'weapon', 'bell', 4, { cond: '이 무기를 얻으면 열린다',
      text: '종을 울리면 하늘이 답한다. 번개는 그림자가 있는 곳을 찾아 떨어진다.' }),
    E('weapon_disc', 1, 'weapon', 'disc', 5, { cond: '이 무기를 얻으면 열린다',
      text: '가시 돋친 원반이 습지 위를 날며 닿는 것을 벤다.' }),
    E('weapon_flask', 1, 'weapon', 'flask', 6, { cond: '이 무기를 얻으면 열린다',
      text: '병이 깨진 자리에 보랏빛 안개가 깔린다. 안개 속에 선 그림자는 서서히 녹는다.' }),
    E('weapon_seed', 1, 'weapon', 'seed', 7, { cond: '이 무기를 얻으면 열린다',
      text: '땅에 뿌려 두면 그림자가 다가온 순간 터진다. 솔이 아끼는 씨앗이다.' }),

    // 장비(패시브 10). 비트 8~17
    E('passive_P1', 1, 'passive', 'P1', 8, { cond: '이 패시브를 얻으면 열린다',
      text: '묵직한 팔찌. 차고 있으면 휘두르는 힘이 실린다.' }),
    E('passive_P2', 1, 'passive', 'P2', 9, { cond: '이 패시브를 얻으면 열린다',
      text: '째깍째깍 쉬지 않는 태엽. 곁에 두면 손이 덩달아 빨라진다.' }),
    E('passive_P3', 1, 'passive', 'P3', 10, { cond: '이 패시브를 얻으면 열린다',
      text: '작은 불빛도 크게 비춰 준다. 빛이 닿는 자리가 넓어진다.' }),
    E('passive_P4', 1, 'passive', 'P4', 11, { cond: '이 패시브를 얻으면 열린다',
      text: '모래가 천천히 떨어진다. 켜 둔 빛이 조금 더 오래 머문다.' }),
    E('passive_P5', 1, 'passive', 'P5', 12, { cond: '이 패시브를 얻으면 열린다',
      text: '바람을 타는 가벼운 깃. 쏘아 보낸 것이 더 빨리 난다.' }),
    E('passive_P6', 1, 'passive', 'P6', 13, { cond: '이 패시브를 얻으면 열린다',
      text: '진흙에 빠지지 않는 장화. 습지를 걷는 발이 가벼워진다.' }),
    E('passive_P7', 1, 'passive', 'P7', 14, { cond: '이 패시브를 얻으면 열린다',
      text: '안에서 작은 불꽃이 뛰는 심장. 등불이 더 크게, 더 오래 탄다.' }),
    E('passive_P8', 1, 'passive', 'P8', 15, { cond: '이 패시브를 얻으면 열린다',
      text: '말굽 모양 돌. 흩어진 보석이 제 발로 굴러온다.' }),
    E('passive_P9', 1, 'passive', 'P9', 16, { cond: '이 패시브를 얻으면 열린다',
      text: '마디가 진 등딱지. 웬만한 부딪힘은 대신 받아 준다.' }),
    E('passive_P10', 1, 'passive', 'P10', 17, { cond: '이 패시브를 얻으면 열린다',
      text: '서로 마주 보는 손거울 두 개. 비친 빛이 하나 더 생긴다.' }),

    // 그림자(적 9). 비트 34~42
    E('enemy_mite', 3, 'enemy', 'mite', 34, { cond: '아직 쓰러뜨린 적이 없다',
      text: '꺼진 불에서 떨어진 그을음이 다리를 얻었다. 약하지만 끝없이 몰려온다.' }),
    E('enemy_moth', 3, 'enemy', 'moth', 35, { cond: '아직 쓰러뜨린 적이 없다',
      text: '빛을 미워하면서도 빛을 향해 난다. 비틀비틀 흔들리며 다가온다.' }),
    E('enemy_mudling', 3, 'enemy', 'mudling', 36, { cond: '아직 쓰러뜨린 적이 없다',
      text: '습지 바닥이 느릿느릿 일어섰다. 굼뜨지만 쉽게 밀리지 않는다.' }),
    E('enemy_spore', 3, 'enemy', 'spore', 37, { cond: '아직 쓰러뜨린 적이 없다',
      text: '터질 듯 부푼 포자. 쓰러지면 잠시 뒤 터지니 곁에 머물지 말 것.' }),
    E('enemy_rusthelm', 3, 'enemy', 'rusthelm', 38, { cond: '아직 쓰러뜨린 적이 없다',
      text: '습지에 가라앉은 옛 투구에 그림자가 들어앉았다. 단단하고 고집이 세다.' }),
    E('enemy_eye', 3, 'enemy', 'eye', 39, { cond: '아직 쓰러뜨린 적이 없다',
      text: '멀리서 지켜보다가 어둠 덩이를 쏜다. 다가가면 물러난다.' }),
    E('enemy_boar', 3, 'enemy', 'boar', 40, { cond: '아직 쓰러뜨린 적이 없다',
      text: '발을 구르면 곧 달려든다는 뜻이다. 곧게만 달리니 옆으로 비키면 된다.' }),
    E('enemy_crow', 3, 'enemy', 'crow', 41, { cond: '아직 쓰러뜨린 적이 없다',
      text: '재 구름에서 떼 지어 내려와 곧장 날아간다. 돌아보지 않는다.' }),
    E('enemy_thief', 3, 'enemy', 'thief', 42, { cond: '아직 쓰러뜨린 적이 없다',
      text: '빈 등롱 틀을 등에 진 그림자 족제비. 불을 훔치면 달아난다. 쫓아가 잡으면 불꽃을 떨어뜨린다.' }),

    // 그림자(보스 3). 비트: 만남 43~45, 처치 46~48
    E('boss_colossus', 3, 'boss', 'colossus', 43, { bit2: 46, cond: '아직 만난 적이 없다',
      text: '식은 재가 쌓여 일어선 거인. 발밑에 원이 보이면 곧 내려찍는다.',
      text2Lock: '쓰러뜨리면 이야기가 이어진다',
      text2: '거인이 무너진 자리의 재는 아직 따뜻했다. 오래전 누군가의 화로였을지도 모른다.' }),
    E('boss_queen', 3, 'boss', 'queen', 44, { bit2: 47, cond: '아직 만난 적이 없다',
      text: '나방들의 여왕. 사방으로 어둠을 뿌리고 나방 떼를 부른다.',
      text2Lock: '쓰러뜨리면 이야기가 이어진다',
      text2: '여왕의 왕관은 금빛이었다. 한때는 여왕도 빛을 사랑했던 것 같다.' }),
    E('boss_last', 3, 'boss', 'last', 45, { bit2: 48, cond: '아직 만난 적이 없다',
      text: '밤의 가장 깊은 곳에서 오는 것. 긴 선이 보이면 그 길로 달려든다.',
      text2Lock: '쓰러뜨리면 이야기가 이어진다',
      text2: '마지막 그림자가 걷히자 재 구름 사이로 해가 보였다. 등불지기들은 이것을 완전한 새벽이라고 부른다.' }),

    // 등불(등불지기 4). 비트 58~61은 그 등불지기로 새벽을 맞은 기록. 열림 여부는 LW.charUnlocked로 계산한다.
    E('char_oren', 4, 'char', 'oren', 58, {
      text: '가장 먼저 등불을 든 수리부엉이. 말수가 적고 걸음이 고르다. 불씨를 화살처럼 쏘아 길을 연다.',
      text2: '오렌은 새벽이 와도 등불을 바로 끄지 않는다. 다음 밤에 올 누군가가 길을 찾기 쉽게.' }),
    E('char_hanui', 4, 'char', 'hanui', 59, {
      text: '북쪽 눈밭에서 온 흰올빼미. 추위를 겁내지 않고 서리 낫으로 다가오는 것들을 벤다. 날개를 치면 눈보라가 인다.',
      text2: '하늬는 습지의 새벽이 고향의 눈빛과 닮았다고 말한다.' }),
    E('char_sol', 4, 'char', 'sol', 60, {
      text: '몸집이 가장 작은 소쩍새. 누구보다 빠르고 멀리 있는 보석도 잘 찾는다. 주머니에는 터지는 씨앗이 가득하다.',
      text2: '솔은 새벽마다 씨앗 하나를 땅에 심는다. 언젠가 습지에 꽃이 필 거라고 믿는다.' }),
    E('char_miru', 4, 'char', 'miru', 61, {
      text: '하얀 가면 같은 얼굴의 가면올빼미. 서두르지 않고 자리를 고른 뒤 등불을 심어 둔다. 종을 울리면 번개가 답한다.',
      text2: '미루가 등불을 심었던 자리에는 새벽이 지나도 온기가 남는다.' }),

    // 등불(등불과 길 9). 비트 49~57. 그림 참조 id는 LW.ART.fx의 이름과 같다.
    E('road_lantern', 4, 'road', 'lantern', 49, { name: '등불의 불', cond: '판을 시작하면 열린다',
      text: '등불지기의 등불에 담긴 불. 그림자에 닿을 때마다 줄어들고, 다 꺼지면 그 밤은 끝난다.' }),
    E('road_gem', 4, 'road', 'gem', 50, { name: '보석', cond: '판을 시작하면 열린다',
      text: '그림자가 쓰러지면 삼켰던 빛이 굳어 떨어진다. 모으면 등불지기가 자란다.' }),
    E('road_chest', 4, 'road', 'chest', 51, { name: '보물 상자', cond: '상자를 처음 열면 열린다',
      text: '힘센 그림자가 품고 있던 상자. Lv6까지 벼린 무기와 그 짝이 함께 있으면 상자 안에서 새 빛이 깨어난다.' }),
    E('road_candle', 4, 'road', 'candle', 52, { name: '촛대', cond: '촛대를 처음 부수면 열린다',
      text: '옛 등불지기들이 길에 꽂아 둔 촛대. 치면 넘어지며 쓸 만한 것을 내놓는다.' }),
    E('road_oil', 4, 'road', 'oil', 53, { name: '등잔 기름', cond: '등잔 기름을 처음 주우면 열린다',
      text: '등불에 부으면 불이 다시 커진다.' }),
    E('road_bell', 4, 'road', 'bell', 54, { name: '자석종', cond: '자석종을 처음 주우면 열린다',
      text: '한 번 울리면 흩어진 보석이 모두 모여든다.' }),
    E('road_light', 4, 'road', 'light', 55, { name: '정화의 빛', cond: '정화의 빛을 처음 주우면 열린다',
      text: '잠깐 열리는 맑은 빛. 눈에 보이는 그림자를 한꺼번에 걷어 낸다. 힘센 것들은 버틴다.' }),
    E('road_brazier', 4, 'road', 'brazier', 56, { name: '봉화', cond: '봉화를 처음 밝히면 열린다',
      text: '길가의 꺼진 화로. 곁에 머물러 불을 밝히면 빛이 터져 둘레의 그림자를 걷어 낸다. 켜진 봉화 곁에서는 불을 나눠 받는다.' }),
    E('road_flamepick', 4, 'road', 'flamepick', 57, { name: '불꽃', cond: '빼앗긴 불을 처음 되찾으면 열린다',
      text: '도둑이 떨어뜨린 불. 주우면 빼앗긴 만큼 돌아온다. 오래 두면 꺼진다.' }),
    // 새 맵 그믐 숲(DESIGN-170-MAPS.md 8장). 비트 90. 그림은 새로 그리지 않고 봉화 그림을 빌린다(art).
    E('road_gloom', 4, 'road', 'gloom', 90, { name: '그믐 숲', cond: '그믐 숲에서 판을 시작하면 열린다', art: 'brazier',
      text: '달도 별도 없는 숲. 봉화에서 멀어질수록 불이 야위어 간다. 켜진 봉화 곁만이 숨 쉴 자리다.' }),

    // 수첩(이야기 조각 10). 비트 62~71
    E('note_1', 5, 'note', '1', 62, { title: '첫 밤', cond: '판을 한 번 끝냄',
      text: '첫 밤. 등불은 생각보다 작았고 밤은 생각보다 길었다. 그래도 불은 끝까지 따뜻했다.' }),
    E('note_2', 5, 'note', '2', 63, { title: '화로 곁에서', cond: '봉화를 처음 밝힘', inRun: true,
      text: '꺼진 화로에 불을 옮겨 붙였다. 누가 놓아 둔 화로인지는 모른다. 다음에 올 누군가를 위해 나도 하나쯤 밝혀 두기로 했다.' }),
    E('note_3', 5, 'note', '3', 64, { title: '불 도둑', cond: '심지 도둑을 처음 처치', inRun: true,
      text: '족제비가 훔친 불을 빈 등롱에 넣고 달아났다. 그 애도 추웠던 걸까. 그래도 불은 돌려받아야 한다.' }),
    E('note_4', 5, 'note', '4', 65, { title: '재의 거인', cond: '잿더미 거인을 처음 처치', inRun: true,
      text: '거인이 쓰러지고 상자가 남았다. 밤은 빼앗기만 하는 줄 알았는데, 돌려주기도 한다.' }),
    E('note_5', 5, 'note', '5', 66, { title: '두 번째 등불', cond: '하늬가 열림',
      text: '북쪽에서 흰올빼미가 왔다. 등불이 둘이 되니 밤이 반으로 줄어든 것 같다.' }),
    E('note_6', 5, 'note', '6', 67, { title: '새 빛', cond: '진화를 처음 달성', inRun: true,
      text: '오래 쓴 무기가 상자 앞에서 다른 빛이 되었다. 짝이 맞는 물건을 함께 지니고 있었기 때문이다. 수첩에 조합을 적어 둔다.' }),
    E('note_7', 5, 'note', '7', 68, { title: '여왕의 밤', cond: '밤나방 여왕을 처음 처치', inRun: true,
      text: '여왕의 날개가 접히자 나방들이 흩어졌다. 날이 밝으려면 아직 한 고비가 남았다.' }),
    E('note_8', 5, 'note', '8', 69, { title: '첫 새벽', cond: '완주 1회',
      text: '하늘 끝이 잿빛에서 살구빛으로 바뀌었다. 새벽이다. 짧았지만 분명히 왔다.' }),
    E('note_9', 5, 'note', '9', 70, { title: '넷이 모이다', cond: '등불지기 4명이 모두 열림',
      text: '수리부엉이, 흰올빼미, 소쩍새, 가면올빼미. 등불 넷이 한자리에 모였다. 이제 누가 쉬어도 불은 꺼지지 않는다.' }),
    E('note_10', 5, 'note', '10', 71, { title: '완전한 새벽', cond: '완전한 새벽 1회',
      text: '마지막 그림자가 걷히고 해가 떴다. 습지에 우리 그림자가 생겼다, 빛이 만든 그림자다. 밤은 다시 오고, 우리는 다시 지킬 것이다.' }),
    // 비트 91. 그믐 숲에서 새벽을 맞으면 판 중에 codex-watch가 바로 연다
    E('note_11', 5, 'note', '11', 91, { title: '그믐밤', cond: '그믐 숲에서 새벽을 맞음', inRun: true,
      text: '숲에는 새벽이 더디게 왔다. 봉화에서 봉화로 불을 옮기며 걸었다. 어둠 속에서도 길은 이어져 있었다.' })
  ];

  // 유물(18). 비트 72~89(예비 영역의 앞 18개)는 새 표시와 seen에만 쓴다. 열림은 비트가 아니라 LW.relics.have()(서버 장부 사본)가 정한다.
  // 이름, 효과 줄(effect), 이야기(text), 잠긴 조건(cond)은 LW.RELICS(js/data/relics.js)에서 읽는다. 목록 순서가 비트 순서다.
  const RL = LW.RELICS ? LW.RELICS.LIST : [];
  let i;
  for (i = 0; i < RL.length; i++) {
    ENTRIES.push(E('relic_' + RL[i].id, 2, 'relic', RL[i].id, 72 + i, { name: RL[i].name, effect: RL[i].desc, text: RL[i].lore, cond: LW.RELICS.LOCKED_HINT }));
  }

  const byId = Object.create(null);
  for (i = 0; i < ENTRIES.length; i++) byId[ENTRIES[i].id] = ENTRIES[i];

  LW.CODEX = {
    BITS: 128,                       // 저장하는 비트 수(예비 포함)
    RULE: '무기 Lv6 + 짝 패시브 + 상자 = 진화',
    SECTIONS: SECTIONS,
    GROUPS: GROUPS,
    WORLD: WORLD,
    ENTRIES: ENTRIES,
    BY_ID: byId
  };
})();
