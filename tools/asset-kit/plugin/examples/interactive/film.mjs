const lights = {
  blueGlow: {
    kind: 'lamplight',
    at: [-2.6, 1.9],
    up: 1.2,
    colour: '#5aa8ff',
    brightness: 0.8,
    reach: 7,
  },
  purpleGlow: {
    kind: 'lamplight',
    at: [3.6, 2.4],
    up: 1.4,
    colour: '#b46bff',
    brightness: 0.8,
    reach: 7,
  },
  lantern: {
    kind: 'lamplight',
    at: [-0.4, -0.6],
    up: 1.8,
    colour: '#ffd9a0',
    brightness: 0.7,
    reach: 8,
  },
};
/** Lying down, with its legs folded and its head on the ground. */
const asleep = (s) => {
  const front = { forward: -70 };
  const back = { forward: -80 };
  const folded = { forward: -20 };
  return s.pose(
    'Bear',
    {
      frontLeftShoulder: front,
      frontRightShoulder: front,
      frontLeftKnee: folded,
      frontRightKnee: folded,
      backLeftHip: back,
      backRightHip: back,
      neck: { forward: 30 },
      head: { forward: 10 },
    },
    0,
  );
};
export default {
  mix: { music: 0.5, effects: 0.6 },
  scenes: {
    cave: {
      lights,
      music: [{ sound: 'macleod/Music/night-cave', loop: true }],
      before: (s) => [s.colours('cool')],
      frames: {
        1.1: (s) => {
          s.camera({ push: 1.4, crane: -0.4 });
          s.from('Chester', { at: [-3.4, 1.2], turn: 90 });
          s.now(asleep(s));
          return [
            s.inOrder(
              s.walk('Chester', { way: 'sneaking' }),
              s.look('Chester', 'Bear'),
              s.face('Chester', 'surprised'),
            ),
            s.effect('blueCrystals', 'sparkles', { size: 0.8, seconds: 5 }),
            s.flicker('blueGlow', 5.5, 0.9),
          ];
        },
        1.2: (s) => {
          s.camera({ push: 0.8 });
          s.now(asleep(s));
          return [
            s.inOrder(
              s.together(
                s.say(2),
                s.at(1.6, s.look('Chester', 'camera')),
                s.at(2.4, s.gesture('Chester', 'shrug')),
              ),
              s.effect('golden stone', 'sparkles', { size: 0.5, seconds: 1.5 }),
            ),
          ];
        },
      },
      extras: {
        chime: (s) => [
          s.together(
            s.sound('freesound/Effect/magic-sparkles'),
            s.effect('blueCrystals', 'sparkles', { seconds: 1.5 }),
            s.effect('purpleCrystals', 'sparkles', { seconds: 1.5 }),
          ),
        ],
      },
    },
    friends: {
      lights,
      music: [{ sound: 'commons/Music/guabina', loop: true, fadeIn: 0.5 }],
      before: (s) => [s.colours('warm', 1.5)],
      frames: {
        2.1: (s) => {
          s.camera({ push: 0.6, orbit: 10 });
          s.from('Bear', { up: -0.37 });
          s.now(asleep(s));
          return [
            s.light('lantern', { brightness: 1, seconds: 2 }),
            s.inOrder(
              s.wait(0.4),
              s.pose('Bear', { neck: { forward: -25 }, head: { forward: -10 } }, 0.6),
              s.together(s.relax('Bear', 1.2), s.glide('Bear', { seconds: 1.2 })),
              s.repeat(
                2,
                s.pose('Bear', { neck: { forward: 20 } }, 0.25),
                s.pose('Bear', { neck: { forward: -20 } }, 0.25),
              ),
            ),
            s.at(1.6, s.face('Chester', 'happy'), s.say(2)),
          ];
        },
        2.2: (s) => {
          s.camera({ orbit: 30 });
          return [
            s.sound('freesound/Effect/magic-sparkles'),
            s.act('Chester', 'jump'),
            s.do('Bear', 'turn', ['left', 1], { duration: 1.6 }),
            s.effect('Bear', 'sparkles', { size: 1.4, seconds: 5 }),
            s.effect('Chester', 'sparkles', { size: 1.2, seconds: 5 }),
            s.at(2, s.gesture('Chester', 'clap')),
          ];
        },
      },
    },
    sneeze: {
      lights: {
        ...lights,
        lantern: {
          kind: 'lamplight',
          at: [2.1, 0.7],
          up: 1.1,
          colour: '#ffc940',
          brightness: 1,
          reach: 6,
        },
      },
      music: [{ sound: 'macleod/Music/sneaky-adventure', loop: true }],
      frames: {
        3.1: (s) => {
          s.camera({ push: 0.4 });
          s.now(asleep(s));
          return [
            s.effect('golden stone', 'sparkles', { size: 1, seconds: 5, colour: 'yellow' }),
            s.sound('kenney/Effect/coins-1'),
            s.face('Chester', 'surprised'),
            s.inOrder(
              s.look('Chester', 'golden stone'),
              s.wait(0.5),
              s.together(
                s.say(2),
                s.at(1.4, s.shake(0.04, 3)),
                s.at(1.4, s.sound('kenney/Effect/a-wooden-thud-1')),
              ),
            ),
          ];
        },
        3.2: (s) => {
          s.camera({ slide: -1.2 });
          s.from('Chester', { at: [1.1, 1.0], turn: -80 });
          s.from('Bear', { at: [1.8, 2.4], turn: -70 });
          return [
            s.walk('Chester', { run: true }),
            s.at(0.4, s.walk('Bear', { run: true })),
            s.effect('Chester', 'smoke', { size: 0.5, seconds: 2 }),
          ];
        },
      },
    },
  },
};
