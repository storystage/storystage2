/** The Light on the Cliff: how each frame of the approved storyboard moves, looks and sounds. */
export default {
  mix: { speech: 1, music: 0.55, effects: 0.5 },
  scenes: {
    cliff: {
      lights: {
        lampRoom: { kind: 'lamplight', at: [-7, 14], up: 16.5, brightness: 1, reach: 40 },
        lantern: {
          kind: 'lamplight',
          at: [-1.6, -0.6],
          up: 2.3,
          brightness: 0.5,
          colour: '#9db7ff',
          reach: 9,
        },
        fireLight: { kind: 'firelight', at: [3.2, 0.9], up: 0.7, brightness: 0, reach: 12 },
      },
      music: [{ sound: 'macleod/Music/night-cave', carriesOn: true }],
      ambience: ['freesound/Effect/heavy-rain', { sound: 'freesound/Effect/fire', from: '1.6' }],
      before: (s) => [
        s.weather('rain', { heaviness: 0.8 }),
        s.colours('cool'),
        s.show('flames', 0, 0),
      ],
      frames: {
        1.1: (s) => {
          s.camera({ push: 2, crane: 0.6, style: 'easeOut' });
          return [
            s.at(
              0.6,
              s.light('lampRoom', { brightness: 0.3, seconds: 0.4 }),
              s.light('lampRoom', { brightness: 1, seconds: 0.4 }),
              s.light('lampRoom', { brightness: 0, seconds: 0.5 }),
            ),
            s.at(2, s.shake(0.03, 2)),
            s.at(1.9, s.together(s.look('Juno', 'lighthouse'), s.look('Nan', 'lighthouse'))),
          ];
        },
        1.2: (s) => {
          s.camera({ push: 0.7, slide: 0.3 });
          s.from('Juno', { at: [-2, 1.1], turn: 90 });
          return [
            s.inOrder(
              s.walk('Juno', { run: true }),
              s.together(s.look('Juno', 'Nan'), s.look('Nan', 'Juno'), s.face('Juno', 'surprised')),
              s.together(s.say(2), s.at(0.5, s.gesture('Juno', 'point'))),
              s.face('Nan', 'sad'),
              s.together(s.say(3), s.at(1.6, s.look('Nan', 'camera'))),
            ),
          ];
        },
        1.3: (s) => {
          s.camera({ push: 0.45 });
          return [
            s.focus('Juno', 0.6),
            s.inOrder(
              s.look('Juno', 'log1'),
              s.together(s.face('Juno', 'surprised'), s.wait(0.7)),
              s.look('Juno', 'camera'),
              s.together(s.face('Juno', 'happy'), s.say(5)),
            ),
          ];
        },
        1.4: (s) => {
          s.camera({ slide: 2, style: 'even', seconds: 2.6 });
          s.from('Juno', { at: [-1.2, 0.7], turn: 90 });
          s.from('Nan', { at: [-2.3, 1.3], turn: 90 });
          return [
            s.walk('Juno', { run: true }),
            s.walk('Nan', { run: true }),
            s.repeat(
              3,
              s.together(
                s.sound('kenney/Effect/footsteps-leather-1'),
                s.effect('Juno', 'splash', { size: 0.25, seconds: 0.2, joint: 'leftFoot' }),
              ),
              s.wait(0.25),
            ),
          ];
        },
        1.5: (s) => {
          s.camera({ orbit: -22, push: 0.6 });
          return [
            s.pose('Nan', { chest: { forward: 28 } }, 0.8),
            s.reach('Nan', 'log3'),
            s.look('Juno', 'log3'),
            s.inOrder(
              s.wait(0.5),
              s.together(s.effect('log3', 'smoke', { size: 0.5, seconds: 5 }), s.say(7)),
              s.together(
                s.sound('freesound/Effect/fireball-whoosh'),
                s.light('fireLight', { brightness: 0.7, seconds: 0.5 }),
                s.show('flames', 0.6, 1),
                s.effect('log3', 'embers', { size: 0.6, seconds: 2 }),
                s.face('Nan', 'happy'),
                s.face('Juno', 'surprised'),
              ),
            ),
          ];
        },
        1.6: (s) => {
          s.camera({ push: -1.8, crane: 0.8 });
          s.now(s.colours('warm', 1.5));
          return [
            s.light('fireLight', { brightness: 1, reach: 20, seconds: 1 }),
            s.show('flames', 1, 0.8),
            s.hover('flames', { seconds: 6, bob: 0.05 }),
            s.effect('log3', 'embers', { size: 1.6, seconds: 5.5 }),
            s.effect('log2', 'smoke', { size: 1, seconds: 5.5 }),
            s.face('Juno', 'happy'),
            s.face('Nan', 'happy'),
            s.at(0.6, s.act('Juno', 'jump')),
            s.at(1, s.gesture('Nan', 'clap')),
            s.at(1.2, s.flicker('fireLight', 4, 1)),
            s.at(5, s.fadeOut(1)),
          ];
        },
      },
    },
    sea: {
      lights: { glow: { kind: 'firelight', at: [-14, 40], up: 9, brightness: 0, reach: 45 } },
      ambience: ['freesound/Effect/sea', 'freesound/Effect/rain'],
      before: (s) => [s.weather('rain', { heaviness: 0.7 }), s.colours('cool')],
      frames: {
        2.1: (s) => {
          s.camera({ slide: 2.5, crane: 0.4 });
          s.from('Boat', { at: [-3, 6], turn: 90 });
          return [
            s.glide('Boat', { bob: 0.18, seconds: 5, style: 'even' }),
            s.repeat(
              2,
              s.do('Boat', 'roll', ['left', 0.02], { duration: 0.6 }),
              s.do('Boat', 'roll', ['right', 0.02], { duration: 0.6 }),
            ),
            s.at(1.4, s.light('glow', { brightness: 1, seconds: 2 })),
          ];
        },
        2.2: (s) => {
          s.camera({ orbit: 25, slide: -1.5 });
          s.from('Boat', { at: [0, 6], turn: 90 });
          return [
            s.sound('freesound/Effect/foghorn'),
            s.effect('Boat', 'splash', { size: 0.8, seconds: 5 }),
            s.glide('Boat', { seconds: 5.5, bob: 0.15, smooth: true }),
            s.at(5, s.fadeOut(1)),
          ];
        },
      },
    },
    morning: {
      lights: {
        sunrise: {
          kind: 'lamplight',
          at: [2, -3],
          up: 3,
          colour: '#ffd2a0',
          brightness: 0.6,
          reach: 12,
        },
      },
      music: [{ sound: 'musopen/Music/grieg-peer-gynt-morning-mood', fadeOut: 2 }],
      before: (s) => [s.colours('warm'), s.sunFlare(0.5)],
      frames: {
        3.1: (s) => {
          s.camera({ push: 0.5, crane: -0.6 });
          s.from('Seagull', { at: [3.6, 3.4], up: 2.2, turn: -30, lean: 35 });
          return [
            s.effect('log2', 'smoke', { size: 0.4, seconds: 4 }),
            s.inOrder(
              s.glide('Seagull', { seconds: 2.2, style: 'easeOut' }),
              s.sound('freesound/Effect/seagull-cries'),
            ),
            s.at(2, s.look('Juno', 'Seagull')),
          ];
        },
        3.2: (s) => {
          s.camera({ push: 0.6, orbit: 8 });
          return [
            s.inOrder(
              s.together(s.look('Juno', 'Nan'), s.look('Nan', 'Juno'), s.face('Juno', 'happy')),
              s.say(2),
              s.together(s.face('Nan', 'happy'), s.gesture('Nan', 'nod'), s.at(0.3, s.say(3))),
            ),
          ];
        },
        3.3: (s) => {
          s.camera({ crane: 0.5, push: -2 });
          s.from('Seagull', { at: [1.7, 0.9], turn: 160 });
          return [
            s.gesture('Juno', 'wave'),
            s.at(0.4, s.gesture('Nan', 'wave')),
            s.at(0.6, s.glide('Seagull', { seconds: 4.5, smooth: true })),
            s.at(2.2, s.gesture('Juno', 'wave')),
            s.at(1.2, s.sound('freesound/Effect/foghorn')),
            s.face('Juno', 'happy'),
            s.face('Nan', 'happy'),
            s.at(4.6, s.fadeOut(1.4)),
          ];
        },
      },
    },
  },
};
