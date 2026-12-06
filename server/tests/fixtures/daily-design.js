// gen-bounds 시험용 LW.DAILY(js/data/daily.js와 같은 모양). 켜진 변형자는 order 순서대로, kpmMul은 1이 아닌 것만 나간다.
LW.DAILY = {
  mods: {
    swift: { name: 'a', desc: 'a', on: true },
    tough: { name: 'b', desc: 'b', kpmMul: 1.5, on: true },
    beacons: { name: 'c', desc: 'c', on: false },
    sharp: { name: 'd', desc: 'd', kpmMul: 1, on: true }
  },
  order: ['swift', 'tough', 'beacons', 'sharp']
};
