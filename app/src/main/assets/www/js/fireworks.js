(function () {
  const canvas = document.getElementById('fireworksCanvas');
  const hudEl = document.querySelector('.hud');
  const hintEl = document.getElementById('hint');
  const showToggleEl = document.getElementById('showToggle');
  const soundToggleEl = document.getElementById('soundToggle');
  const bloomToggleEl = document.getElementById('bloomToggle');
  const skyToggleEl = document.getElementById('skyToggle');
  const bgmToggleEl = document.getElementById('bgmToggle');

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let soundEnabled = true;
  let bloomEnabled = true;
  let bgmStarted = false;
  let showEnabled = false;
  let nextShowTimer = null;

  // 顶部栏自动隐藏控制：启动 3 秒自动隐藏，触摸顶部再次显现，3 秒无操作继续隐藏
  let hudHideTimer = null;
  let hudVisible = true;

  function showHudTemporarily() {
    if (!hudEl) return;
    hudVisible = true;
    hudEl.classList.remove('hud-hidden');
    if (hudHideTimer) clearTimeout(hudHideTimer);
    hudHideTimer = setTimeout(function () {
      hudVisible = false;
      hudEl.classList.add('hud-hidden');
    }, 3000);
  }
  showHudTemporarily();

  // 5 套精美夜空背景预设（每套对应专属地面剪影）
  const SKY_THEMES = [
    { id: 0, label: '深邃蓝' }, // 城市剪影
    { id: 1, label: '极光翠' }, // 雪山松林
    { id: 2, label: '星云紫' }, // 奇幻城堡
    { id: 3, label: '暮色金' }, // 飞檐亭台
    { id: 4, label: '静谧黑' }  // 海面灯塔
  ];
  let skyThemeIdx = 0;

  // 4 首氛围背景音乐 + 关闭
  const BGM_TRACKS = [
    { label: '节庆', src: 'audio/bgm_festive.mp3',  vol: 0.26 },
    { label: '星夜', src: 'audio/bgm_symphony.mp3', vol: 0.24 },
    { label: '八音', src: 'audio/bgm_musicbox.mp3', vol: 0.28 },
    { label: '爵士', src: 'audio/bgm_jazz.mp3',     vol: 0.22 },
    { label: '关',   src: null,                     vol: 0.0 }
  ];
  let bgmIdx = 0;
  let bgmAudio = new Audio(BGM_TRACKS[0].src);
  bgmAudio.loop = true;
  bgmAudio.preload = 'auto';
  bgmAudio.volume = BGM_TRACKS[0].vol;

  function syncBgmPlayback() {
    const track = BGM_TRACKS[bgmIdx];
    if (!track.src) {
      bgmAudio.pause();
      return;
    }
    if (bgmAudio.getAttribute('data-src') !== track.src) {
      bgmAudio.pause();
      bgmAudio.src = track.src;
      bgmAudio.setAttribute('data-src', track.src);
      bgmAudio.currentTime = 0;
    }
    bgmAudio.volume = track.vol;
    bgmAudio.play().then(function () {
      bgmStarted = true;
    }).catch(function () {});
  }
  bgmAudio.setAttribute('data-src', BGM_TRACKS[0].src);
  let audioCtx = null;
  let masterCompressor = null;
  let launchedCount = 0;

  // 3D 透视焦距
  const FOCAL_LENGTH = 560;
  const MAX_LIGHTS = 16;

  // ============================================================================
  // 05 颜色：真实焰色化学配方（线性 HDR RGB） + 黑体白热 -> 本色 -> 冷却暗红 -> 闪烁熄灭
  // ============================================================================
  const CHEMISTRIES = [
    { id: 'Sr',    label: 'Sr 锶红',      rgb: [1.00, 0.08, 0.05] },
    { id: 'Ba',    label: 'Ba 钡绿',      rgb: [0.10, 1.00, 0.16] },
    { id: 'Cu',    label: 'Cu 铜蓝',      rgb: [0.07, 0.34, 1.00] },
    { id: 'Na',    label: 'Na 钠金',      rgb: [1.00, 0.58, 0.08] },
    { id: 'Ca',    label: 'Ca 钙橙',      rgb: [1.00, 0.28, 0.04] },
    { id: 'K',     label: 'K/Cu 紫罗兰',  rgb: [0.66, 0.15, 1.00] },
    { id: 'SrCu',  label: 'Sr+Cu 樱桃粉', rgb: [1.00, 0.20, 0.50] },
    { id: 'MgAl',  label: 'Mg/Al 镁铝银', rgb: [0.85, 0.93, 1.00] }
  ];

  // 经典双化学层（外层 + 内蕊）礼花弹组合
  const DUO_CHEMISTRIES = [
    { outer: 3, inner: 2, label: 'Na 钠金 + Cu 铜蓝' },
    { outer: 0, inner: 7, label: 'Sr 锶红 + Mg 银白' },
    { outer: 2, inner: 6, label: 'Cu 铜蓝 + 樱桃粉' },
    { outer: 1, inner: 3, label: 'Ba 钡绿 + Na 钠金' },
    { outer: 5, inner: 3, label: '紫罗兰 + Na 钠金' }
  ];

  function pickShellChemistry(preferredId) {
    if (preferredId) {
      const found = CHEMISTRIES.find(function (c) { return c.id === preferredId; });
      if (found) {
        return {
          label: found.label,
          primary: found.rgb,
          secondary: found.rgb,
          sample: function () { return found.rgb; }
        };
      }
    }

    const r = Math.random();
    // 58% 纯正单一金属盐焰色，28% 双层金属盐蕊心撞色，14% 多盐复合绚彩
    if (r < 0.58) {
      const c = CHEMISTRIES[Math.floor(Math.random() * CHEMISTRIES.length)];
      return {
        label: c.label,
        primary: c.rgb,
        secondary: c.rgb,
        sample: function () { return c.rgb; }
      };
    }
    if (r < 0.86) {
      const d = DUO_CHEMISTRIES[Math.floor(Math.random() * DUO_CHEMISTRIES.length)];
      const c1 = CHEMISTRIES[d.outer].rgb;
      const c2 = CHEMISTRIES[d.inner].rgb;
      return {
        label: d.label,
        primary: c1,
        secondary: c2,
        sample: function (tNorm, isInner) {
          if (isInner) return c2;
          return (Math.floor(tNorm * 8) % 2 === 1 && Math.random() < 0.35) ? c2 : c1;
        }
      };
    }

    const offset = Math.floor(Math.random() * CHEMISTRIES.length);
    return {
      label: '多盐复合焰色',
      primary: CHEMISTRIES[offset].rgb,
      secondary: CHEMISTRIES[(offset + 2) % CHEMISTRIES.length].rgb,
      sample: function (tNorm) {
        const idx = (offset + Math.floor(tNorm * 5)) % CHEMISTRIES.length;
        return CHEMISTRIES[idx].rgb;
      }
    };
  }

  // 根据粒子剩余寿命计算黑体热辐射 -> 化学本色 -> 冷却暗红 -> 闪烁熄灭的 HDR 线性色彩
  function evaluateParticleHDRColor(baseRgb, lifeRatio, peakHDR, strobeSeed, canStrobe, ageSec) {
    // 1. 刚爆开初期：3000K+ 炽热白热（White-Hot），核心亮度高达 12 ~ 16 倍
    let r, g, b, intensity;
    if (lifeRatio > 0.82) {
      const w = (lifeRatio - 0.82) / 0.18; // 0 -> 1
      r = baseRgb[0] * (1 - w * 0.75) + 1.0 * (w * 0.75);
      g = baseRgb[1] * (1 - w * 0.75) + 0.96 * (w * 0.75);
      b = baseRgb[2] * (1 - w * 0.75) + 0.88 * (w * 0.75);
      intensity = peakHDR * (0.65 + 0.35 * w);
    } else if (lifeRatio > 0.28) {
      // 2. 中期：纯正金属盐特征光谱本色
      const m = (lifeRatio - 0.28) / 0.54;
      r = baseRgb[0];
      g = baseRgb[1];
      b = baseRgb[2];
      intensity = peakHDR * (0.20 + 0.45 * Math.pow(m, 0.8));
    } else {
      // 3. 末期：冷却为炭火暗红（~1200K 黑体），伴随闪烁熄灭
      const c = Math.max(0, lifeRatio / 0.28);
      const emberR = 0.85;
      const emberG = 0.11 * c;
      const emberB = 0.015 * c;
      const mix = c * c;
      r = emberR * (1 - mix) + baseRgb[0] * mix;
      g = emberG * (1 - mix) + baseRgb[1] * mix;
      b = emberB * (1 - mix) + baseRgb[2] * mix;
      intensity = peakHDR * 0.20 * Math.pow(c, 1.15);
    }

    // 闪烁熄灭（Strobe）：消散阶段发生化学脉动爆闪，瞬间冲上高动态范围峰值
    let strobeSpike = 0;
    if (canStrobe && lifeRatio < 0.62 && lifeRatio > 0.02) {
      const wave = Math.sin(ageSec * 26.0 + strobeSeed * 17.3) * Math.sin(ageSec * 11.0 + strobeSeed * 5.7);
      if (wave > 0.68) {
        strobeSpike = (wave - 0.68) / 0.32;
        intensity += peakHDR * 0.95 * strobeSpike * Math.min(1, lifeRatio * 2.4);
        // 爆闪核心偏银白高光
        r = r * 0.55 + 0.45;
        g = g * 0.55 + 0.45;
        b = b * 0.55 + 0.45;
      } else if (lifeRatio < 0.35) {
        // 闪烁间隙变暗，强化一明一暗的闪烁熄灭感
        intensity *= 0.38;
      }
    }

    return {
      r: r * intensity,
      g: g * intensity,
      b: b * intensity,
      strobeSpike: strobeSpike
    };
  }

  // ============================================================================
  // 07 环境音效：深沉滚雷 + 真实声速延迟（v_sound = 340 m/s，声比光晚到）
  // ============================================================================
  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
        masterCompressor = audioCtx.createDynamicsCompressor();
        masterCompressor.threshold.setValueAtTime(-6, audioCtx.currentTime);
        masterCompressor.knee.setValueAtTime(14, audioCtx.currentTime);
        masterCompressor.ratio.setValueAtTime(5, audioCtx.currentTime);
        masterCompressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
        masterCompressor.release.setValueAtTime(0.22, audioCtx.currentTime);
        masterCompressor.connect(audioCtx.destination);
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    loadCheerBuffer();
    return audioCtx;
  }

  // 主礼花弹真实空爆声效：短促厚实气压冲击 + 多频段宽体轰鸣 + 远空自然散射回声
  function playThunderSound(distMeters, scaleBoost) {
    const ac = ensureAudio();
    if (!ac || !masterCompressor) return;
    const now = ac.currentTime;

    // 距离衰减与大气高频吸收（越远越低沉柔和）
    const distAtten = Math.max(0.45, Math.min(1.08, 260 / Math.max(150, distMeters))) * (scaleBoost || 1);
    const bodyCutoff = Math.max(360, Math.min(820, 960 - distMeters * 1.1));
    const hasStereo = typeof ac.createStereoPanner === 'function';

    function connectToMaster(node, panVal) {
      if (hasStereo && panVal !== undefined) {
        const panner = ac.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, panVal)), now);
        node.connect(panner);
        panner.connect(masterCompressor);
      } else {
        node.connect(masterCompressor);
      }
    }

    // 辅助：生成带有机起伏颗粒感的噪声缓冲区
    function makeOrganicNoise(duration, brownCoeff, jitterScale) {
      const len = Math.floor(ac.sampleRate * duration);
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0;
      let swell = 1;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        // 混合粉红/布朗滤波，比纯布朗噪声更像真实空气爆炸湍流
        b0 = (b0 + brownCoeff * white) / (1 + brownCoeff);
        b1 = b1 * 0.992 + white * 0.08;
        if ((i & 255) === 0) {
          swell = 0.68 + Math.random() * 0.52 * (jitterScale || 1);
        }
        data[i] = (b0 * 2.8 + b1 * 0.55) * swell;
      }
      return buf;
    }

    // 1. 真实爆心气压重击（短促饱满，去掉电子味长正弦滑音）
    const punchOsc = ac.createOscillator();
    const punchGain = ac.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(98 + Math.random() * 22, now);
    punchOsc.frequency.exponentialRampToValueAtTime(28, now + 0.19);

    const punchFilter = ac.createBiquadFilter();
    punchFilter.type = 'lowpass';
    punchFilter.frequency.setValueAtTime(160, now);

    punchGain.gain.setValueAtTime(0.001, now);
    punchGain.gain.linearRampToValueAtTime(0.95 * distAtten, now + 0.008);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    punchOsc.connect(punchFilter);
    punchFilter.connect(punchGain);
    connectToMaster(punchGain, (Math.random() - 0.5) * 0.2);
    punchOsc.start(now);
    punchOsc.stop(now + 0.30);

    // 2. 冲击波主炸响（宽频瞬态“轰——”，真实烟花药量爆开的厚重质感）
    const blastDur = 0.55 + Math.random() * 0.15;
    const blastSrc = ac.createBufferSource();
    blastSrc.buffer = makeOrganicNoise(blastDur, 0.12, 0.6);

    const blastLP = ac.createBiquadFilter();
    blastLP.type = 'lowpass';
    blastLP.frequency.setValueAtTime(bodyCutoff, now);
    blastLP.frequency.exponentialRampToValueAtTime(110, now + blastDur);
    blastLP.Q.setValueAtTime(0.85, now);

    const blastHP = ac.createBiquadFilter();
    blastHP.type = 'highpass';
    blastHP.frequency.setValueAtTime(34, now);

    const blastGain = ac.createGain();
    blastGain.gain.setValueAtTime(0.001, now);
    blastGain.gain.linearRampToValueAtTime(1.55 * distAtten, now + 0.012);
    blastGain.gain.exponentialRampToValueAtTime(0.28 * distAtten, now + 0.16);
    blastGain.gain.exponentialRampToValueAtTime(0.001, now + blastDur);

    blastSrc.connect(blastLP);
    blastLP.connect(blastHP);
    blastHP.connect(blastGain);
    connectToMaster(blastGain, (Math.random() - 0.5) * 0.35);
    blastSrc.start(now);

    // 3. 绵长滚雷余韵（低频空气翻涌，自然拖尾 2.0 ~ 2.6 秒）
    const rumbleDur = 2.0 + Math.random() * 0.6;
    const rumbleSrc = ac.createBufferSource();
    rumbleSrc.buffer = makeOrganicNoise(rumbleDur, 0.055, 1.0);

    const rumbleLP = ac.createBiquadFilter();
    rumbleLP.type = 'lowpass';
    rumbleLP.frequency.setValueAtTime(240 + Math.random() * 55, now);
    rumbleLP.frequency.exponentialRampToValueAtTime(52, now + rumbleDur);
    rumbleLP.Q.setValueAtTime(0.7, now);

    const rumbleGain = ac.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.82 * distAtten, now + 0.045);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + rumbleDur);

    rumbleSrc.connect(rumbleLP);
    rumbleLP.connect(rumbleGain);
    connectToMaster(rumbleGain, (Math.random() - 0.5) * 0.5);
    rumbleSrc.start(now);

    // 4. 远空与城市楼宇多点散射回声（立体声微弱延迟回荡，避免机械单次回音）
    const echoSpecs = [
      { delay: 0.19 + Math.random() * 0.06, gain: 0.38, cutoff: 260, pan: -0.55 },
      { delay: 0.39 + Math.random() * 0.10, gain: 0.28, cutoff: 190, pan:  0.58 },
      { delay: 0.68 + Math.random() * 0.18, gain: 0.18, cutoff: 140, pan: -0.25 }
    ];
    for (let i = 0; i < echoSpecs.length; i++) {
      const es = echoSpecs[i];
      const eDur = 1.2 + i * 0.35;
      const eSrc = ac.createBufferSource();
      eSrc.buffer = makeOrganicNoise(eDur, 0.065, 1.1);

      const eFilter = ac.createBiquadFilter();
      eFilter.type = 'lowpass';
      eFilter.frequency.setValueAtTime(es.cutoff, now + es.delay);
      eFilter.frequency.exponentialRampToValueAtTime(48, now + es.delay + eDur);

      const eGain = ac.createGain();
      eGain.gain.setValueAtTime(0.001, now + es.delay);
      eGain.gain.linearRampToValueAtTime(es.gain * distAtten, now + es.delay + 0.06);
      eGain.gain.exponentialRampToValueAtTime(0.001, now + es.delay + eDur);

      eSrc.connect(eFilter);
      eFilter.connect(eGain);
      connectToMaster(eGain, es.pan);
      eSrc.start(now + es.delay);
    }

    // 5. 极其细微的火星散落空气沙响（增强真实烟花辨识度，不刺耳）
    const fizzDur = 0.65 + Math.random() * 0.25;
    const fizzLen = Math.floor(ac.sampleRate * fizzDur);
    const fizzBuf = ac.createBuffer(1, fizzLen, ac.sampleRate);
    const fizzData = fizzBuf.getChannelData(0);
    for (let i = 0; i < fizzLen; i++) {
      const env = Math.pow(1 - i / fizzLen, 1.8);
      const pop = Math.random() < 0.006 ? (Math.random() * 2 - 1) * 1.4 : (Math.random() * 2 - 1) * 0.16;
      fizzData[i] = pop * env;
    }
    const fizzSrc = ac.createBufferSource();
    fizzSrc.buffer = fizzBuf;

    const fizzBP = ac.createBiquadFilter();
    fizzBP.type = 'bandpass';
    fizzBP.frequency.setValueAtTime(Math.max(420, 760 - distMeters * 0.55), now + 0.05);
    fizzBP.Q.setValueAtTime(0.9, now + 0.05);

    const fizzGain = ac.createGain();
    fizzGain.gain.setValueAtTime(0.001, now + 0.04);
    fizzGain.gain.linearRampToValueAtTime(0.18 * distAtten, now + 0.09);
    fizzGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05 + fizzDur);

    fizzSrc.connect(fizzBP);
    fizzBP.connect(fizzGain);
    connectToMaster(fizzGain, (Math.random() - 0.5) * 0.6);
    fizzSrc.start(now + 0.04);
  }

  // 子发射器（如十字分裂弹二次绽放）的轻柔远空闷响
  function playSubEmitterRumbling(distMeters) {
    const ac = ensureAudio();
    if (!ac || !masterCompressor) return;
    const now = ac.currentTime;
    const atten = Math.max(0.25, Math.min(0.6, 240 / Math.max(160, distMeters)));

    const subOsc = ac.createOscillator();
    const subGain = ac.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(64 + Math.random() * 14, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.45 * atten, now + 0.018);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    subOsc.connect(subGain);
    subGain.connect(masterCompressor);
    subOsc.start(now);
    subOsc.stop(now + 0.48);
  }

  // 真实人声欢呼录音（3 段不同风格的实录欢呼：“Yeah!”、“Yay!”、“Woo! Bravo!”）
  const CHEER_FILES = ['audio/cheer_1.mp3', 'audio/cheer_2.mp3', 'audio/cheer_3.mp3'];
  let lastCheerTimeMs = 0;
  const cheerBuffers = [null, null, null];
  let cheerLoadStarted = false;
  const cheerFallbackAudios = CHEER_FILES.map(function (src) {
    const a = new Audio(src);
    a.preload = 'auto';
    return a;
  });

  function loadCheerBuffer() {
    if (cheerLoadStarted || !audioCtx) return;
    cheerLoadStarted = true;
    CHEER_FILES.forEach(function (url, idx) {
      fetch(url)
        .then(function (res) {
          if (!res.ok) throw new Error(url + ' HTTP ' + res.status);
          return res.arrayBuffer();
        })
        .then(function (arr) {
          return audioCtx.decodeAudioData(arr);
        })
        .then(function (decoded) {
          cheerBuffers[idx] = decoded;
        })
        .catch(function () {
          // file:// 直接双击打开时自动回退到 HTMLAudioElement 播放
          cheerBuffers[idx] = null;
        });
    });
  }

  function playCrowdCheer() {
    const ac = ensureAudio();
    if (!ac || !masterCompressor) return;
    loadCheerBuffer();

    const nowMs = performance.now();
    // 冷却间隔防止连点时重叠嘈杂
    if (nowMs - lastCheerTimeMs < 2600) return;
    lastCheerTimeMs = nowMs;

    const idx = Math.floor(Math.random() * CHEER_FILES.length);
    const cheerDelay = 0.22 + Math.random() * 0.38;
    // cheer_3 只截取前 3.6 秒的“Woo! Bravo!”温暖欢呼，去掉后面的讲话声
    const targetVolume = idx === 2 ? (0.38 + Math.random() * 0.14) : (0.42 + Math.random() * 0.16);
    const buf = cheerBuffers[idx];

    if (buf) {
      const startT = ac.currentTime + cheerDelay;
      const playDuration = idx === 2 ? Math.min(buf.duration, 3.6) : buf.duration;

      const src = ac.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(0.96 + Math.random() * 0.08, startT);

      const gain = ac.createGain();
      const fadeIn = 0.14;
      gain.gain.setValueAtTime(0.001, startT);
      gain.gain.linearRampToValueAtTime(targetVolume, startT + fadeIn);
      gain.gain.setValueAtTime(targetVolume, startT + Math.max(fadeIn + 0.2, playDuration - 0.8));
      gain.gain.exponentialRampToValueAtTime(0.001, startT + playDuration);

      src.connect(gain);
      gain.connect(masterCompressor);
      src.start(startT, 0, playDuration + 0.05);
    } else {
      // file:// 兼容回退播放
      setTimeout(function () {
        if (!soundEnabled) return;
        const a = cheerFallbackAudios[idx].cloneNode();
        a.volume = Math.min(0.65, targetVolume);
        a.play().catch(function () {});
        const maxMs = idx === 2 ? 3600 : 5000;
        setTimeout(function () {
          const fadeTimer = setInterval(function () {
            if (a.volume > 0.05) {
              a.volume = Math.max(0, a.volume - 0.06);
            } else {
              a.pause();
              clearInterval(fadeTimer);
            }
          }, 90);
        }, Math.max(800, maxMs - 800));
      }, cheerDelay * 1000);
    }
  }

  // ============================================================================
  // 城市剪影与星空背景生成
  // ============================================================================
  let cityBuildings = [];
  let nightStars = [];

  function generateCityAndStars() {
    cityBuildings = [];
    nightStars = [];

    // 远景薄雾高楼层 + 近景纯黑剪影建筑层
    const layers = [
      { minW: 34, maxW: 78, minH: 0.045, maxH: 0.135, layer: 0 },
      { minW: 28, maxW: 72, minH: 0.030, maxH: 0.105, layer: 1 }
    ];

    for (let l = 0; l < layers.length; l++) {
      const cfg = layers[l];
      let x = -15;
      while (x < width + 30) {
        const bw = cfg.minW + Math.random() * (cfg.maxW - cfg.minW);
        const bh = height * (cfg.minH + Math.random() * (cfg.maxH - cfg.minH));
        const hasSpire = Math.random() < 0.24;
        const hasStep = Math.random() < 0.42;

        // 少量温暖微弱的万家灯火小窗
        const windows = [];
        if (bh > 28 && bw > 26) {
          const cols = Math.max(2, Math.floor((bw - 10) / 9));
          const rows = Math.max(2, Math.floor((bh - 12) / 11));
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              if (Math.random() < (l === 1 ? 0.12 : 0.07)) {
                windows.push({
                  wx: x + 6 + c * ((bw - 12) / cols),
                  wy: height - bh + 8 + r * ((bh - 14) / rows),
                  ww: 2.4,
                  wh: 3.4,
                  warmth: Math.random()
                });
              }
            }
          }
        }

        cityBuildings.push({
          x: x,
          w: bw,
          h: bh,
          layer: cfg.layer,
          hasSpire: hasSpire,
          spireH: bh * (0.18 + Math.random() * 0.24),
          hasStep: hasStep,
          stepW: bw * (0.52 + Math.random() * 0.22),
          stepH: bh * (0.14 + Math.random() * 0.16),
          windows: windows
        });

        x += bw * (0.76 + Math.random() * 0.34);
      }
    }

    // 夜空微弱繁星
    const starCount = Math.min(140, Math.floor((width * height) / 11000));
    for (let i = 0; i < starCount; i++) {
      nightStars.push({
        x: Math.random() * width,
        y: Math.random() * height * 0.76,
        size: 0.7 + Math.random() * 1.2,
        phase: Math.random() * Math.PI * 2,
        bright: 0.15 + Math.random() * 0.45
      });
    }
  }

  // ============================================================================
  // 粒子、烟雾、声波延迟与镜头震动状态
  // ============================================================================
  const rockets = [];
  const stars = [];
  const smokePuffs = [];
  const skyLights = [];
  const pendingAcoustics = [];
  const ambientMeteors = [];
  let nextAmbientMeteorSec = 2.6 + Math.random() * 2.5;

  let shakeTrauma = 0;
  let shakeTime = 0;
  let camOffsetX = 0;
  let camOffsetY = 0;

  function addCameraShake(amount) {
    shakeTrauma = Math.min(1.0, shakeTrauma + amount);
  }

  // 烟花爆炸震动反馈（优先调用安卓原生振动桥接，兼容手机浏览器 Vibration API）
  function triggerVibration(durationMs, amplitude) {
    const ms = Math.max(12, Math.min(260, Math.round(durationMs)));
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.vibrate === 'function') {
        const amp = amplitude !== undefined ? Math.max(1, Math.min(255, Math.round(amplitude))) : 160;
        window.AndroidBridge.vibrate(ms, amp);
        return;
      }
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch (e) {
      // 忽略不支持震动的设备
    }
  }

  function scheduleAcousticWave(distMeters, shellLabel, chemLabel, isSubEmitter) {
    const delaySec = distMeters / 340.0;
    pendingAcoustics.push({
      remainSec: delaySec,
      totalDelaySec: delaySec,
      distMeters: distMeters,
      shellLabel: shellLabel,
      chemLabel: chemLabel,
      isSubEmitter: !!isSubEmitter
    });

    if (!isSubEmitter) {
      // 保留声波调度队列，已移除顶部文字状态栏
    }
  }

  // 3D 透视投影辅助
  function project3D(cx, cy, rx, ry, rz) {
    const denom = Math.max(120, FOCAL_LENGTH + rz);
    const scale = FOCAL_LENGTH / denom;
    return {
      x: cx + rx * scale,
      y: cy + ry * scale,
      scale: scale
    };
  }

  function rotate3D(x, y, z, rx, ry, rz) {
    const cosX = Math.cos(rx), sinX = Math.sin(rx);
    const y1 = y * cosX - z * sinX;
    const z1 = y * sinX + z * cosX;

    const cosY = Math.cos(ry), sinY = Math.sin(ry);
    const x2 = x * cosY + z1 * sinY;
    const z2 = -x * sinY + z1 * cosY;

    const cosZ = Math.cos(rz), sinZ = Math.sin(rz);
    const x3 = x2 * cosZ - y1 * sinZ;
    const y3 = x2 * sinZ + y1 * cosZ;

    return { x: x3, y: y3, z: z2 };
  }

  // ============================================================================
  // 01 物理 + 02 拖尾 + 05 焰色生命周期 + 06 子发射器：FireworkStar 类
  // ============================================================================
  class FireworkStar {
    constructor(opts) {
      this.cx = opts.cx;
      this.cy = opts.cy;
      this.rx = opts.rx || 0;
      this.ry = opts.ry || 0;
      this.rz = opts.rz || 0;

      this.vx = opts.vx;
      this.vy = opts.vy;
      this.vz = opts.vz;

      // 01 物理微分方程 v' = g - k*v 的空气阻力系数 k 与重力加速度 g
      this.dragK = opts.dragK !== undefined ? opts.dragK : 2.65;
      this.gravityG = opts.gravityG !== undefined ? opts.gravityG : 128.0;

      this.rgb = opts.rgb;
      this.peakHDR = opts.peakHDR !== undefined ? opts.peakHDR : 13.5;
      this.size = opts.size !== undefined ? opts.size : 3.2;

      this.maxAge = opts.maxAge !== undefined ? opts.maxAge : 2.3;
      this.age = 0;

      // 02 历史运动轨迹（记录过去 0.17s ~ 0.48s 的真实空间坐标）
      this.trailDuration = opts.trailDuration !== undefined ? opts.trailDuration : 0.24;
      this.history = [];
      this.recordAccumulator = 0;

      this.canStrobe = opts.canStrobe !== undefined ? opts.canStrobe : true;
      this.strobeSeed = Math.random() * 100;

      // 06 子发射器（crossette 十字分裂 / floral 末梢开花 / willowEmber 垂柳落星）
      this.subEmitter = opts.subEmitter || null;
      this.subTriggered = false;
      this.subTriggerRatio = opts.subTriggerRatio !== undefined ? opts.subTriggerRatio : 0.56;
      this.distMeters = opts.distMeters || 280;
      this.dead = false;

      // 记录初始出生点
      const p0 = project3D(this.cx, this.cy, this.rx, this.ry, this.rz);
      this.history.push({ t: 0, sx: p0.x, sy: p0.y, scale: p0.scale });
    }

    update(dt) {
      this.age += dt;
      if (this.age >= this.maxAge) {
        if (this.subEmitter === 'floral' && !this.subTriggered) {
          this.triggerSubBurst();
        }
        this.dead = true;
        return;
      }

      // 01 真实空气阻力与重力积分：dv/dt = g - k*v
      const damp = Math.exp(-this.dragK * dt);
      const invK = 1.0 / Math.max(0.05, this.dragK);
      // 位移精确积分 + 速度精确衰减
      const vxOld = this.vx;
      const vyOld = this.vy;
      const vzOld = this.vz;
      const vTerm = this.gravityG * invK;

      this.rx += vxOld * (1 - damp) * invK;
      this.rz += vzOld * (1 - damp) * invK;
      this.ry += vTerm * dt + (vyOld - vTerm) * (1 - damp) * invK;

      this.vx = vxOld * damp;
      this.vz = vzOld * damp;
      this.vy = vyOld * damp + vTerm * (1 - damp);

      const proj = project3D(this.cx, this.cy, this.rx, this.ry, this.rz);

      // 采样并修剪过去 trailDuration 秒内的真实轨迹点
      this.history.push({ t: this.age, sx: proj.x, sy: proj.y, scale: proj.scale });
      const cutoff = this.age - this.trailDuration;
      while (this.history.length > 2 && this.history[1].t < cutoff) {
        this.history.shift();
      }

      const lifeRatio = 1.0 - this.age / this.maxAge;

      // 06 子发射器：十字分裂弹（Crossette）在急刹车后分裂成 4 颗十字子星
      if (this.subEmitter === 'crossette' && !this.subTriggered && lifeRatio <= this.subTriggerRatio) {
        this.subTriggered = true;
        this.triggerCrossetteSplit();
        this.dead = true;
        return;
      }

      // 06 垂柳/流星沿途洒落细微暗金余烬
      if (this.subEmitter === 'willow' && lifeRatio < 0.78 && Math.random() < dt * 11.0) {
        stars.push(new FireworkStar({
          cx: this.cx,
          cy: this.cy,
          rx: this.rx,
          ry: this.ry,
          rz: this.rz,
          vx: this.vx * 0.15 + (Math.random() - 0.5) * 28,
          vy: this.vy * 0.25 + Math.random() * 22,
          vz: this.vz * 0.15 + (Math.random() - 0.5) * 28,
          dragK: 3.4,
          gravityG: 95,
          rgb: this.rgb,
          peakHDR: 6.5,
          size: 1.45,
          maxAge: 0.55 + Math.random() * 0.45,
          trailDuration: 0.10,
          canStrobe: true
        }));
      }
    }

    triggerCrossetteSplit() {
      const splitSpeed = 145 + Math.random() * 45;
      const dirs = [
        [1, 0, 0.2],
        [-1, 0, -0.2],
        [0, 1, -0.2],
        [0, -1, 0.2]
      ];
      const rotAngle = Math.random() * Math.PI;
      const ca = Math.cos(rotAngle), sa = Math.sin(rotAngle);

      // 局部小型闪光光源
      const p = project3D(this.cx, this.cy, this.rx, this.ry, this.rz);
      skyLights.push({
        x: p.x,
        y: p.y,
        rgb: this.rgb,
        intensity: 0.45,
        decay: 2.6,
        radius: 140
      });

      if (Math.random() < 0.22) {
        scheduleAcousticWave(this.distMeters, 'Crossette 分裂', '', true);
      }
      triggerVibration(22, 85);

      for (let i = 0; i < dirs.length; i++) {
        const dx = dirs[i][0] * ca - dirs[i][1] * sa;
        const dy = dirs[i][0] * sa + dirs[i][1] * ca;
        const dz = dirs[i][2];
        stars.push(new FireworkStar({
          cx: this.cx,
          cy: this.cy,
          rx: this.rx,
          ry: this.ry,
          rz: this.rz,
          vx: this.vx * 0.35 + dx * splitSpeed,
          vy: this.vy * 0.35 + dy * splitSpeed,
          vz: this.vz * 0.35 + dz * splitSpeed,
          dragK: 2.9,
          gravityG: 130,
          rgb: this.rgb,
          peakHDR: 14.0,
          size: 2.35,
          maxAge: 1.05 + Math.random() * 0.35,
          trailDuration: 0.22,
          canStrobe: true
        }));
      }
    }

    triggerSubBurst() {
      const subCount = 7;
      const p = project3D(this.cx, this.cy, this.rx, this.ry, this.rz);
      skyLights.push({
        x: p.x,
        y: p.y,
        rgb: this.rgb,
        intensity: 0.55,
        decay: 2.8,
        radius: 150
      });

      if (Math.random() < 0.25) {
        scheduleAcousticWave(this.distMeters, '二次子爆', '', true);
      }
      triggerVibration(18, 70);

      for (let i = 0; i < subCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = 95 + Math.random() * 45;
        stars.push(new FireworkStar({
          cx: this.cx,
          cy: this.cy,
          rx: this.rx,
          ry: this.ry,
          rz: this.rz,
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.cos(phi) * spd,
          vz: Math.sin(phi) * Math.sin(theta) * spd,
          dragK: 3.3,
          gravityG: 115,
          rgb: this.rgb,
          peakHDR: 15.0,
          size: 1.9,
          maxAge: 0.65 + Math.random() * 0.3,
          trailDuration: 0.14,
          canStrobe: true
        }));
      }
    }
  }

  // 上升烟花弹：极淡微光轨迹 + 高度随机 + 最高点停顿蓄力后爆开
  class Rocket {
    constructor(clickX, clickY) {
      const startSpread = Math.min(width * 0.18, 120);
      this.startX = Math.max(50, Math.min(width - 50, clickX + (Math.random() - 0.5) * startSpread));
      this.startY = height - 24;

      const randomHeightShift = (Math.random() - 0.55) * height * 0.36;
      const baseLift = height * 0.14;
      this.targetX = Math.max(85, Math.min(width - 85, clickX + (Math.random() - 0.5) * 36));
      this.targetY = Math.max(
        height * 0.09,
        Math.min(height * 0.56, clickY - baseLift + randomHeightShift)
      );
      // 随机远近景深 Z（决定透视大小和声速传播距离）
      this.targetZ = (Math.random() - 0.45) * 180;

      this.x = this.startX;
      this.y = this.startY;

      const dist = Math.hypot(this.targetX - this.startX, this.targetY - this.startY) || 1;
      this.flightDuration = Math.max(1.22, Math.min(1.92, dist / 330));
      this.elapsed = 0;

      // 顶点停顿 0.30 ~ 0.45 秒再引爆
      this.pauseDuration = 0.30 + Math.random() * 0.15;
      this.pauseElapsed = 0;
      this.isHovering = false;

      this.chem = pickShellChemistry();
      this.history = [{ t: 0, sx: this.x, sy: this.y }];
      this.exploded = false;
    }

    update(dt) {
      if (!this.isHovering) {
        this.elapsed += dt;
        const p = Math.min(1, this.elapsed / this.flightDuration);
        const easeOut = 1 - Math.pow(1 - p, 2.35);

        this.x = this.startX + (this.targetX - this.startX) * p;
        this.y = this.startY + (this.targetY - this.startY) * easeOut;

        this.history.push({ t: this.elapsed, sx: this.x, sy: this.y });
        const cutoff = this.elapsed - 0.16;
        while (this.history.length > 2 && this.history[1].t < cutoff) {
          this.history.shift();
        }

        if (p >= 1) {
          this.isHovering = true;
          this.x = this.targetX;
          this.y = this.targetY;
        }
      } else {
        this.pauseElapsed += dt;
        this.y += 7.5 * dt;
        if (this.history.length > 1) {
          this.history.shift();
        }
        if (this.pauseElapsed >= this.pauseDuration) {
          this.exploded = true;
          explodeShell(this.x, this.y, this.targetZ, this.chem);
        }
      }
    }
  }

  // ============================================================================
  // 烟花礼花弹造型与多层次爆开生成
  // ============================================================================
  const SHELL_TYPES = [
    { id: 'heart',         label: '3D 心形礼花' },
    { id: 'willow',        label: '金柳垂柳 (Willow)' },
    { id: 'crossette',     label: '十字分裂 (Crossette)' },
    { id: 'strobe',        label: '闪光锦冠 (Strobe)' },
    { id: 'meteor',        label: '流星簇射' },
    { id: 'chrysanthemum', label: '双层蕊心菊花' },
    { id: 'star',          label: '3D 五角星' },
    { id: 'flower',        label: '立体花朵' },
    { id: 'butterfly',     label: '立体蝴蝶' },
    { id: 'ring',          label: '土星双环' }
  ];

  function generate3DShapeDirs(shapeId) {
    const pts = [];

    if (shapeId === 'heart') {
      const count = 128;
      for (let i = 0; i < count; i++) {
        const tNorm = i / count;
        const t = tNorm * Math.PI * 2;
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const z = Math.sin(t * 2) * 0.16 + (Math.random() - 0.5) * 0.12;
        pts.push({ dx: x / 16, dy: y / 16, dz: z, tNorm: tNorm });
      }
      return pts;
    }

    if (shapeId === 'star') {
      const spikes = 5;
      const vertices = [];
      for (let i = 0; i < spikes * 2; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / spikes;
        const r = i % 2 === 0 ? 1.06 : 0.44;
        const z = i % 2 === 0 ? 0.18 : -0.18;
        vertices.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r, z: z });
      }
      const seg = 12;
      const total = vertices.length * seg;
      let idx = 0;
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i];
        const b = vertices[(i + 1) % vertices.length];
        for (let s = 0; s < seg; s++) {
          const f = s / seg;
          pts.push({
            dx: a.x + (b.x - a.x) * f,
            dy: a.y + (b.y - a.y) * f,
            dz: a.z + (b.z - a.z) * f,
            tNorm: idx++ / total
          });
        }
      }
      return pts;
    }

    if (shapeId === 'flower') {
      const petals = Math.random() < 0.5 ? 5 : 6;
      const count = 126;
      for (let i = 0; i < count; i++) {
        const tNorm = i / count;
        const t = tNorm * Math.PI * 2;
        const r = 0.36 + 0.68 * Math.abs(Math.cos((petals * t) / 2));
        const z = -0.24 * r * r + (Math.random() - 0.5) * 0.08;
        pts.push({ dx: Math.cos(t) * r, dy: Math.sin(t) * r, dz: z, tNorm: tNorm });
      }
      return pts;
    }

    if (shapeId === 'butterfly') {
      const count = 130;
      for (let i = 0; i < count; i++) {
        const tNorm = i / count;
        const t = tNorm * Math.PI * 2;
        const r = Math.exp(Math.sin(t)) - 2 * Math.cos(4 * t) + Math.pow(Math.sin((2 * t - Math.PI) / 24), 5);
        const norm = r / 3.25;
        const dx = Math.cos(t) * norm;
        const dy = -Math.sin(t) * norm;
        pts.push({ dx: dx, dy: dy, dz: Math.abs(dx) * 0.34, tNorm: tNorm });
      }
      return pts;
    }

    if (shapeId === 'ring') {
      const sphereCount = 80;
      const ga = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < sphereCount; i++) {
        const y = 1 - (i / (sphereCount - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i;
        pts.push({
          dx: Math.cos(theta) * rad * 0.60,
          dy: y * 0.60,
          dz: Math.sin(theta) * rad * 0.60,
          tNorm: i / sphereCount,
          isInner: true
        });
      }
      const ringCount = 84;
      for (let i = 0; i < ringCount; i++) {
        const tNorm = i / ringCount;
        const t = tNorm * Math.PI * 2;
        pts.push({
          dx: Math.cos(t) * 1.24,
          dy: 0,
          dz: Math.sin(t) * 1.24,
          tNorm: tNorm,
          isInner: false
        });
      }
      return pts;
    }

    // 默认 3D 斐波那契球面均匀分布
    const count = 160;
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = ga * i;
      const jitter = 0.93 + Math.random() * 0.14;
      pts.push({
        dx: Math.cos(theta) * rad * jitter,
        dy: y * jitter,
        dz: Math.sin(theta) * rad * jitter,
        tNorm: i / count
      });
    }
    return pts;
  }

  function spawnSmokeCloud(cx, cy, baseRgb) {
    const count = 11 + Math.floor(Math.random() * 6);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * 38;
      smokePuffs.push({
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist * 0.75,
        vx: Math.cos(angle) * (10 + Math.random() * 18) + 6, // 微风缓慢吹拂
        vy: Math.sin(angle) * (8 + Math.random() * 14) - 7,  // 热烟气轻微上浮
        radius: 42 + Math.random() * 46,
        growRate: 14 + Math.random() * 12,
        age: 0,
        maxAge: 5.5 + Math.random() * 3.0,
        density: 0.24 + Math.random() * 0.16,
        selfRgb: baseRgb
      });
    }
    // 限制烟雾团上限保证性能
    if (smokePuffs.length > 220) {
      smokePuffs.splice(0, smokePuffs.length - 220);
    }
  }

  function explodeShell(cx, cy, cz, chem) {
    // 挑选烟花造型：兼顾心形、垂柳、分裂、闪光、流星与各式立体造型
    const r = Math.random();
    let shellMeta;
    if (r < 0.20) shellMeta = SHELL_TYPES[0];      // 心形
    else if (r < 0.35) shellMeta = SHELL_TYPES[1]; // 垂柳 Willow
    else if (r < 0.50) shellMeta = SHELL_TYPES[2]; // 十字分裂 Crossette
    else if (r < 0.64) shellMeta = SHELL_TYPES[3]; // 闪光锦冠 Strobe
    else if (r < 0.76) shellMeta = SHELL_TYPES[4]; // 流星
    else shellMeta = SHELL_TYPES[5 + Math.floor(Math.random() * 5)];

    // 垂柳弹优先使用温暖的钠金或镁铝银+钠金配方，更具真实礼花质感
    if (shellMeta.id === 'willow' && Math.random() < 0.68) {
      chem = pickShellChemistry('Na');
    }

    const screenScale = Math.max(0.85, Math.min(1.32, Math.min(width, height) / 800));
    const depthScale = FOCAL_LENGTH / Math.max(200, FOCAL_LENGTH + cz);

    // 计算虚拟爆炸距离（175m ~ 510m）-> 决定声波延迟（0.51s ~ 1.50s）
    const distMeters = Math.round(
      175 + ((height - cy) / Math.max(1, height)) * 185 + Math.max(0, cz + 110) * 0.58
    );

    // 07 光瞬间到达：立即点亮夜空、照亮烟雾团，并排入声波延迟队列
    skyLights.push({
      x: cx,
      y: cy,
      rgb: chem.primary,
      intensity: 1.55 * depthScale,
      decay: 1.55,
      radius: (380 + Math.random() * 140) * screenScale
    });

    // 核心爆心高动态范围瞬间白热闪光团
    skyLights.push({
      x: cx,
      y: cy,
      rgb: [1.0, 0.96, 0.90],
      intensity: 2.2 * depthScale,
      decay: 6.5,
      radius: 155 * screenScale
    });

    spawnSmokeCloud(cx, cy, chem.primary);
    // 烟花爆开瞬间立即触发手机震动（按距离调节震动时长与强度）
    const instantVibeScale = Math.max(0.45, Math.min(1.0, 260 / Math.max(160, distMeters)));
    triggerVibration(55 + 75 * instantVibeScale, 125 + 115 * instantVibeScale);
    scheduleAcousticWave(distMeters, shellMeta.label, chem.label, false);

    const ga = Math.PI * (3 - Math.sqrt(5));

    // --- 类型 A：垂柳 WILLOW（长拖尾 0.46s、慢熄灭、金柳低垂） ---
    if (shellMeta.id === 'willow') {
      const count = 115;
      const speedBase = 480 * screenScale * depthScale;
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i + (Math.random() - 0.5) * 0.15;
        const spd = speedBase * (0.82 + Math.random() * 0.34);
        stars.push(new FireworkStar({
          cx: cx,
          cy: cy,
          vx: Math.cos(theta) * rad * spd,
          vy: y * spd - 35,
          vz: Math.sin(theta) * rad * spd,
          dragK: 2.15,
          gravityG: 158,
          rgb: chem.sample(i / count, false),
          peakHDR: 14.5,
          size: 3.0,
          maxAge: 3.4 + Math.random() * 0.9,
          trailDuration: 0.46,
          canStrobe: true,
          subEmitter: 'willow',
          distMeters: distMeters
        }));
      }
      return;
    }

    // --- 类型 B：十字分裂弹 CROSSETTE（急刹车后每颗星再炸裂成 4 颗十字星） ---
    if (shellMeta.id === 'crossette') {
      const count = 48;
      const speedBase = 540 * screenScale * depthScale;
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i + (Math.random() - 0.5) * 0.12;
        const spd = speedBase * (0.90 + Math.random() * 0.20);
        stars.push(new FireworkStar({
          cx: cx,
          cy: cy,
          vx: Math.cos(theta) * rad * spd,
          vy: y * spd,
          vz: Math.sin(theta) * rad * spd,
          dragK: 2.55,
          gravityG: 115,
          rgb: chem.sample(i / count, false),
          peakHDR: 16.0,
          size: 3.6,
          maxAge: 1.55,
          trailDuration: 0.25,
          canStrobe: false,
          subEmitter: 'crossette',
          subTriggerRatio: 0.52 + (Math.random() - 0.5) * 0.08,
          distMeters: distMeters
        }));
      }
      return;
    }

    // --- 类型 C：闪光锦冠弹 STROBE（超高动态范围 16.0 群星高频爆闪 + 末梢子爆） ---
    if (shellMeta.id === 'strobe') {
      const count = 165;
      const speedBase = 560 * screenScale * depthScale;
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i;
        const spd = speedBase * (0.78 + Math.random() * 0.36);
        stars.push(new FireworkStar({
          cx: cx,
          cy: cy,
          vx: Math.cos(theta) * rad * spd,
          vy: y * spd,
          vz: Math.sin(theta) * rad * spd,
          dragK: 2.65,
          gravityG: 122,
          rgb: chem.sample(i / count, i % 3 === 0),
          peakHDR: 16.0,
          size: 3.1,
          maxAge: 2.6 + Math.random() * 0.8,
          trailDuration: 0.24,
          canStrobe: true,
          subEmitter: i % 9 === 0 ? 'floral' : null,
          distMeters: distMeters
        }));
      }
      return;
    }

    // --- 类型 D：流星簇射弹 METEOR（长弧线高速流星 + 璀璨中心星核） ---
    if (shellMeta.id === 'meteor') {
      const count = 36;
      const speedBase = 520 * screenScale * depthScale;
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i + (Math.random() - 0.5) * 0.22;
        const spd = speedBase * (0.78 + Math.random() * 0.42);
        stars.push(new FireworkStar({
          cx: cx,
          cy: cy,
          vx: Math.cos(theta) * rad * spd,
          vy: y * spd - 45,
          vz: Math.sin(theta) * rad * spd,
          dragK: 1.75,
          gravityG: 165,
          rgb: chem.sample(i / count, false),
          peakHDR: 16.0,
          size: 3.7,
          maxAge: 2.6 + Math.random() * 0.7,
          trailDuration: 0.42,
          canStrobe: true,
          subEmitter: 'willow',
          distMeters: distMeters
        }));
      }
      // 中心蕊核
      const coreCount = 46;
      for (let i = 0; i < coreCount; i++) {
        const y = 1 - (i / (coreCount - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i;
        const spd = 230 * screenScale * depthScale * (0.8 + Math.random() * 0.4);
        stars.push(new FireworkStar({
          cx: cx,
          cy: cy,
          vx: Math.cos(theta) * rad * spd,
          vy: y * spd,
          vz: Math.sin(theta) * rad * spd,
          dragK: 2.9,
          gravityG: 115,
          rgb: chem.sample(i / coreCount, true),
          peakHDR: 13.5,
          size: 2.3,
          maxAge: 1.8 + Math.random() * 0.4,
          trailDuration: 0.20,
          canStrobe: true
        }));
      }
      return;
    }

    // --- 类型 E：3D 立体心形 / 五角星 / 花朵 / 蝴蝶 / 土星双环 / 双层蕊心菊花 ---
    const shapePts = generate3DShapeDirs(shellMeta.id);
    const rx = shellMeta.id === 'ring' ? 0.52 + (Math.random() - 0.5) * 0.26 : (Math.random() - 0.5) * 0.56;
    const ry = (Math.random() - 0.5) * 0.76;
    const rz = shellMeta.id === 'ring' ? -0.32 + (Math.random() - 0.5) * 0.28 : (Math.random() - 0.5) * 0.30;

    const burstSpeed = 590 * screenScale * depthScale;

    for (let i = 0; i < shapePts.length; i++) {
      const pt = shapePts[i];
      const rot = rotate3D(pt.dx, pt.dy, pt.dz, rx, ry, rz);
      const jitter = 0.95 + Math.random() * 0.10;
      const isFloralTip = shellMeta.id === 'chrysanthemum' && i % 14 === 0;

      stars.push(new FireworkStar({
        cx: cx,
        cy: cy,
        vx: rot.x * burstSpeed * jitter,
        vy: rot.y * burstSpeed * jitter,
        vz: rot.z * burstSpeed * jitter,
        dragK: 2.68,
        gravityG: 124,
        rgb: chem.sample(pt.tNorm, !!pt.isInner),
        peakHDR: 15.0,
        size: 3.15 + Math.random() * 0.7,
        maxAge: 2.35 + Math.random() * 0.55,
        trailDuration: 0.27,
        canStrobe: true,
        subEmitter: isFloralTip ? 'floral' : null,
        distMeters: distMeters
      }));
    }

    // 内层立体球状花蕊（Pistil），增强双层立体景深
    if (shellMeta.id !== 'ring') {
      const pistilCount = 54;
      for (let i = 0; i < pistilCount; i++) {
        const y = 1 - (i / (pistilCount - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i;
        const spd = burstSpeed * (0.36 + Math.random() * 0.22);
        stars.push(new FireworkStar({
          cx: cx,
          cy: cy,
          vx: Math.cos(theta) * rad * spd,
          vy: y * spd,
          vz: Math.sin(theta) * rad * spd,
          dragK: 2.85,
          gravityG: 118,
          rgb: chem.sample((i / pistilCount + 0.35) % 1, true),
          peakHDR: 13.5,
          size: 2.25,
          maxAge: 1.85 + Math.random() * 0.45,
          trailDuration: 0.20,
          canStrobe: true
        }));
      }
    }
  }

  // ============================================================================
  // 03 & 04 WebGL2 浮点 HDR 帧缓冲 + 多级泛光 (Bloom) + ACES 色调映射渲染器
  // ============================================================================
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: 'high-performance'
  });

  if (!gl) {
    if (hintEl) hintEl.textContent = '当前设备不支持 WebGL2';
    return;
  }

  const extColorBufferFloat = gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(vsSrc, fsSrc) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(prog));
    }
    return prog;
  }

  // 全屏 Quad 顶点着色器
  const FULLSCREEN_VS = `#version 300 es
  layout(location = 0) in vec2 a_pos;
  out vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }`;

  // Pass 1: 多主题深邃夜空 + 动态极光/星云 + 烟花实时染色（Atmosphere Sky Dyeing）
  const SKY_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  out vec4 fragColor;

  uniform vec2 u_res;
  uniform float u_time;
  uniform int u_skyTheme;
  uniform int u_lightCount;
  uniform vec4 u_lights[16];      // (x_px, y_px, intensity, radius_px)
  uniform vec3 u_lightColors[16]; // linear HDR rgb

  void main() {
    // h: 0.0 顶部天顶 -> 1.0 底部地平线
    float h = 1.0 - v_uv.y;
    vec3 sky;

    if (u_skyTheme == 1) {
      // 极光翠幕：靛蓝夜空 + 缓慢飘动的翡翠/天青极光缎带
      vec3 zenith  = vec3(0.003, 0.010, 0.032);
      vec3 midSky  = vec3(0.006, 0.025, 0.058);
      vec3 horizon = vec3(0.010, 0.052, 0.075);
      sky = mix(zenith, midSky, smoothstep(0.0, 0.65, h));
      sky = mix(sky, horizon, smoothstep(0.55, 1.0, h));

      float wave1 = sin(v_uv.x * 4.5 + u_time * 0.24 + h * 2.2) * 0.08
                  + sin(v_uv.x * 9.2 - u_time * 0.16) * 0.035;
      float band1 = exp(-pow((h - 0.34 - wave1) * 5.2, 2.0));
      float wave2 = cos(v_uv.x * 3.8 - u_time * 0.19 + h * 1.8) * 0.07;
      float band2 = exp(-pow((h - 0.48 - wave2) * 6.0, 2.0));
      float shimmer = 0.72 + 0.28 * sin(v_uv.x * 16.0 + u_time * 0.55);

      sky += vec3(0.018, 0.165, 0.125) * band1 * shimmer;
      sky += vec3(0.032, 0.075, 0.195) * band2 * (1.0 - 0.3 * shimmer);
    } else if (u_skyTheme == 2) {
      // 星云紫境：深邃紫靛夜幕 + 柔美洋红/靛蓝星云
      vec3 zenith  = vec3(0.011, 0.004, 0.032);
      vec3 midSky  = vec3(0.032, 0.012, 0.068);
      vec3 horizon = vec3(0.058, 0.022, 0.095);
      sky = mix(zenith, midSky, smoothstep(0.0, 0.60, h));
      sky = mix(sky, horizon, smoothstep(0.55, 1.0, h));

      float diag = (v_uv.x * 0.8 + v_uv.y * 0.6 - 0.72);
      float nebula1 = exp(-diag * diag * 7.5) * (0.65 + 0.35 * sin(v_uv.x * 5.5 + u_time * 0.10));
      float nebula2 = exp(-pow((v_uv.x - 0.28) * 2.4, 2.0) - pow((h - 0.36) * 3.2, 2.0));
      sky += vec3(0.11, 0.022, 0.145) * nebula1 * 0.62;
      sky += vec3(0.028, 0.045, 0.15) * nebula2 * 0.55;
    } else if (u_skyTheme == 3) {
      // 暮色金霞：午夜蓝天顶过渡到温暖琥珀粉金地平线
      vec3 zenith  = vec3(0.006, 0.012, 0.044);
      vec3 midSky  = vec3(0.036, 0.022, 0.066);
      vec3 sunset  = vec3(0.185, 0.062, 0.042);
      vec3 horizon = vec3(0.28,  0.105, 0.038);
      sky = mix(zenith, midSky, smoothstep(0.0, 0.55, h));
      sky = mix(sky, sunset, smoothstep(0.48, 0.86, h));
      sky = mix(sky, horizon, smoothstep(0.80, 1.0, h));
    } else if (u_skyTheme == 4) {
      // 静谧纯黑：高对比度纯黑夜空，让烟花色彩最纯粹突出
      sky = vec3(0.0005, 0.0006, 0.0012);
    } else {
      // 深邃蓝夜（默认）
      vec3 zenith  = vec3(0.004, 0.011, 0.042);
      vec3 midSky  = vec3(0.009, 0.026, 0.082);
      vec3 horizon = vec3(0.020, 0.052, 0.138);
      sky = mix(zenith, midSky, smoothstep(0.0, 0.62, h));
      sky = mix(sky, horizon, smoothstep(0.55, 1.0, h));
    }

    // 夜空与地平线薄雾被烟花实时染色
    vec2 fragPx = vec2(v_uv.x * u_res.x, (1.0 - v_uv.y) * u_res.y);
    for (int i = 0; i < 16; i++) {
      if (i >= u_lightCount) break;
      vec4 L = u_lights[i];
      float d = length(fragPx - L.xy);
      float normD = d / max(1.0, L.w);
      float scatter = L.z / (1.0 + normD * normD * 2.6);
      float wideGlow = L.z * 0.22 * exp(-normD * 1.15);
      sky += u_lightColors[i] * (scatter * 0.28 + wideGlow);

      // 地平线大气漫反射微光
      float horizDist = abs(fragPx.x - L.x) / max(1.0, u_res.x * 0.38);
      float horizBand = smoothstep(0.62, 1.0, h) * exp(-horizDist * horizDist * 1.8);
      sky += u_lightColors[i] * (L.z * 0.09 * horizBand);
    }

    fragColor = vec4(sky, 1.0);
  }`;

  // Pass 2: 体积烟雾团被周围烟花动态照亮（Illuminated Volumetric Smoke）
  const SMOKE_VS = `#version 300 es
  in vec2 a_quad;       // [-1, 1]
  in vec3 a_centerRad;  // (cx_px, cy_px, radius_px)
  in vec4 a_smokeMeta;  // (alpha, seed, selfR, selfG)
  in float a_selfB;

  uniform vec2 u_res;

  out vec2 v_local;
  out vec2 v_worldPx;
  out float v_alpha;
  out vec3 v_selfRgb;

  void main() {
    v_local = a_quad;
    vec2 px = a_centerRad.xy + a_quad * a_centerRad.z;
    v_worldPx = px;
    v_alpha = a_smokeMeta.x;
    v_selfRgb = vec3(a_smokeMeta.z, a_smokeMeta.w, a_selfB);

    vec2 clip = vec2(
      (px.x / u_res.x) * 2.0 - 1.0,
      1.0 - (px.y / u_res.y) * 2.0
    );
    gl_Position = vec4(clip, 0.0, 1.0);
  }`;

  const SMOKE_FS = `#version 300 es
  precision highp float;
  in vec2 v_local;
  in vec2 v_worldPx;
  in float v_alpha;
  in vec3 v_selfRgb;
  out vec4 fragColor;

  uniform int u_lightCount;
  uniform vec4 u_lights[16];
  uniform vec3 u_lightColors[16];

  void main() {
    float r2 = dot(v_local, v_local);
    if (r2 > 1.0) discard;

    // 柔和烟团密度分布 + 伪体积法线朝向
    float soft = pow(1.0 - r2, 1.85);
    vec3 normal = normalize(vec3(v_local * 0.85, sqrt(max(0.05, 1.0 - r2))));

    // 夜空环境底色 + 被附近所有烟花光源实时立体照亮
    vec3 litColor = vec3(0.012, 0.025, 0.058) + v_selfRgb * 0.025;
    for (int i = 0; i < 16; i++) {
      if (i >= u_lightCount) break;
      vec4 L = u_lights[i];
      vec2 toLight = L.xy - v_worldPx;
      float dist = length(toLight);
      vec3 lightDir = normalize(vec3(toLight / max(1.0, dist), 0.45));
      float ndotl = 0.42 + 0.58 * max(0.0, dot(normal, lightDir));
      float atten = L.z / (1.0 + (dist * dist) / max(900.0, L.w * L.w * 0.42));
      litColor += u_lightColors[i] * (atten * ndotl * 0.68);
    }

    float a = v_alpha * soft;
    fragColor = vec4(litColor * a, a);
  }`;

  // Pass 3: HDR 加法发光几何（拖尾丝带、火星高光核、城市剪影与窗光）
  const HDR_GEOM_VS = `#version 300 es
  in vec2 a_posPx;
  in vec2 a_uv;
  in vec4 a_color; // (hdrR, hdrG, hdrB, mode) mode: 0=拖尾丝带, 1=圆形火星核, 2=纯色建筑/星芒

  uniform vec2 u_res;

  out vec2 v_uv;
  out vec4 v_color;

  void main() {
    v_uv = a_uv;
    v_color = a_color;
    vec2 clip = vec2(
      (a_posPx.x / u_res.x) * 2.0 - 1.0,
      1.0 - (a_posPx.y / u_res.y) * 2.0
    );
    gl_Position = vec4(clip, 0.0, 1.0);
  }`;

  const HDR_GEOM_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  in vec4 v_color;
  out vec4 fragColor;

  void main() {
    float mode = v_color.w;
    if (mode < 0.5) {
      // 0: 丝滑抗锯齿发光运动拖尾（中心脊线超高亮，两侧高斯柔和衰减）
      float d = abs(v_uv.y);
      if (d > 1.0) discard;
      float core = exp(-d * d * 5.2);
      float halo = exp(-d * d * 1.6) * 0.35;
      fragColor = vec4(v_color.rgb * (core + halo), 1.0);
    } else if (mode < 1.5) {
      // 1: 烟花粒子 HDR 核心（峰值亮度可达 16.0）
      float r2 = dot(v_uv, v_uv);
      if (r2 > 1.0) discard;
      float r = sqrt(r2);
      float hotCore = exp(-r2 * 11.0);
      float glow = pow(1.0 - r, 2.2) * 0.45;
      fragColor = vec4(v_color.rgb * (hotCore + glow), 1.0);
    } else {
      // 2: 实心几何（城市剪影遮罩 / 窗光 / 衍射星芒）
      fragColor = vec4(v_color.rgb, 1.0);
    }
  }`;

  // Pass 4A: Bloom 提取超亮 HDR 高光（阈值 ~ 0.9）
  const BLOOM_PREFILTER_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  out vec4 fragColor;
  uniform sampler2D u_tex;

  void main() {
    vec3 c = texture(u_tex, v_uv).rgb;
    float brightness = max(max(c.r, c.g), c.b);
    float knee = 0.65;
    float threshold = 0.85;
    float soft = clamp(brightness - threshold + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / (4.0 * knee + 0.0001);
    float contrib = max(soft, brightness - threshold) / max(brightness, 0.0001);
    fragColor = vec4(c * contrib, 1.0);
  }`;

  // Pass 4B: 13-tap 降采样模糊（层层提取扩散高光）
  const BLOOM_DOWNSAMPLE_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  out vec4 fragColor;
  uniform sampler2D u_tex;
  uniform vec2 u_texelSize;

  void main() {
    vec2 t = u_texelSize;
    vec3 a = texture(u_tex, v_uv + vec2(-2.0, -2.0) * t).rgb;
    vec3 b = texture(u_tex, v_uv + vec2( 0.0, -2.0) * t).rgb;
    vec3 c = texture(u_tex, v_uv + vec2( 2.0, -2.0) * t).rgb;
    vec3 d = texture(u_tex, v_uv + vec2(-2.0,  0.0) * t).rgb;
    vec3 e = texture(u_tex, v_uv).rgb;
    vec3 f = texture(u_tex, v_uv + vec2( 2.0,  0.0) * t).rgb;
    vec3 g = texture(u_tex, v_uv + vec2(-2.0,  2.0) * t).rgb;
    vec3 h = texture(u_tex, v_uv + vec2( 0.0,  2.0) * t).rgb;
    vec3 i = texture(u_tex, v_uv + vec2( 2.0,  2.0) * t).rgb;

    vec3 j = texture(u_tex, v_uv + vec2(-1.0, -1.0) * t).rgb;
    vec3 k = texture(u_tex, v_uv + vec2( 1.0, -1.0) * t).rgb;
    vec3 l = texture(u_tex, v_uv + vec2(-1.0,  1.0) * t).rgb;
    vec3 m = texture(u_tex, v_uv + vec2( 1.0,  1.0) * t).rgb;

    vec3 res = e * 0.125;
    res += (a + c + g + i) * 0.03125;
    res += (b + d + f + h) * 0.0625;
    res += (j + k + l + m) * 0.125;
    fragColor = vec4(res, 1.0);
  }`;

  // Pass 4C: 9-tap 帐篷滤波升采样叠加（让溢出的泛光极其柔滑无方块感）
  const BLOOM_UPSAMPLE_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  out vec4 fragColor;
  uniform sampler2D u_tex;
  uniform vec2 u_texelSize;
  uniform float u_weight;

  void main() {
    vec2 t = u_texelSize * 1.35;
    vec3 sum = vec3(0.0);
    sum += texture(u_tex, v_uv + vec2(-t.x, -t.y)).rgb * 1.0;
    sum += texture(u_tex, v_uv + vec2( 0.0, -t.y)).rgb * 2.0;
    sum += texture(u_tex, v_uv + vec2( t.x, -t.y)).rgb * 1.0;
    sum += texture(u_tex, v_uv + vec2(-t.x,  0.0)).rgb * 2.0;
    sum += texture(u_tex, v_uv).rgb                    * 4.0;
    sum += texture(u_tex, v_uv + vec2( t.x,  0.0)).rgb * 2.0;
    sum += texture(u_tex, v_uv + vec2(-t.x,  t.y)).rgb * 1.0;
    sum += texture(u_tex, v_uv + vec2( 0.0,  t.y)).rgb * 2.0;
    sum += texture(u_tex, v_uv + vec2( t.x,  t.y)).rgb * 1.0;
    fragColor = vec4((sum / 16.0) * u_weight, 1.0);
  }`;

  // Pass 5: 最终合成（HDR 原图 + 多级 Bloom 泛光 + 镜头震动偏移 + ACES 电影级色调映射）
  const COMPOSITE_FS = `#version 300 es
  precision highp float;
  in vec2 v_uv;
  out vec4 fragColor;

  uniform sampler2D u_hdrTex;
  uniform sampler2D u_bloomTex;
  uniform float u_bloomStrength;
  uniform vec2 u_shakeUv;

  vec3 acesToneMap(vec3 x) {
    // 超高亮色心自然向炽白退饱和，还原真实光学过曝感
    float lum = dot(x, vec3(0.2126, 0.7152, 0.0722));
    x = mix(x, vec3(lum), clamp((lum - 2.2) / 14.0, 0.0, 0.72));

    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec2 uv = clamp(v_uv + u_shakeUv, vec2(0.001), vec2(0.999));
    vec3 hdr = texture(u_hdrTex, uv).rgb;
    vec3 bloom = texture(u_bloomTex, uv).rgb;
    vec3 combined = hdr + bloom * u_bloomStrength;

    vec3 mapped = acesToneMap(combined);
    // 转换到 sRGB 屏幕显示空间
    vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
    fragColor = vec4(srgb, 1.0);
  }`;

  const skyProg = createProgram(FULLSCREEN_VS, SKY_FS);
  const smokeProg = createProgram(SMOKE_VS, SMOKE_FS);
  const geomProg = createProgram(HDR_GEOM_VS, HDR_GEOM_FS);
  const bloomPrefilterProg = createProgram(FULLSCREEN_VS, BLOOM_PREFILTER_FS);
  const bloomDownProg = createProgram(FULLSCREEN_VS, BLOOM_DOWNSAMPLE_FS);
  const bloomUpProg = createProgram(FULLSCREEN_VS, BLOOM_UPSAMPLE_FS);
  const compositeProg = createProgram(FULLSCREEN_VS, COMPOSITE_FS);

  // 全屏 Quad VAO
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1,  1, -1, -1,  1,
    -1,  1,  1, -1,  1,  1
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // 烟雾 Instanced VAO
  const smokeVao = gl.createVertexArray();
  gl.bindVertexArray(smokeVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  const locSmokeQuad = gl.getAttribLocation(smokeProg, 'a_quad');
  gl.enableVertexAttribArray(locSmokeQuad);
  gl.vertexAttribPointer(locSmokeQuad, 2, gl.FLOAT, false, 0, 0);

  const smokeInstBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, smokeInstBuf);
  const SMOKE_STRIDE = 8 * 4; // cx, cy, rad, alpha, seed, r, g, b
  const locCenterRad = gl.getAttribLocation(smokeProg, 'a_centerRad');
  const locSmokeMeta = gl.getAttribLocation(smokeProg, 'a_smokeMeta');
  const locSelfB = gl.getAttribLocation(smokeProg, 'a_selfB');

  gl.enableVertexAttribArray(locCenterRad);
  gl.vertexAttribPointer(locCenterRad, 3, gl.FLOAT, false, SMOKE_STRIDE, 0);
  gl.vertexAttribDivisor(locCenterRad, 1);

  gl.enableVertexAttribArray(locSmokeMeta);
  gl.vertexAttribPointer(locSmokeMeta, 4, gl.FLOAT, false, SMOKE_STRIDE, 12);
  gl.vertexAttribDivisor(locSmokeMeta, 1);

  gl.enableVertexAttribArray(locSelfB);
  gl.vertexAttribPointer(locSelfB, 1, gl.FLOAT, false, SMOKE_STRIDE, 28);
  gl.vertexAttribDivisor(locSelfB, 1);
  gl.bindVertexArray(null);

  // 动态几何 VAO（8 floats per vertex: x, y, u, v, r, g, b, mode）
  const geomVao = gl.createVertexArray();
  const geomBuf = gl.createBuffer();
  gl.bindVertexArray(geomVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, geomBuf);
  const GEOM_STRIDE = 8 * 4;
  const locPosPx = gl.getAttribLocation(geomProg, 'a_posPx');
  const locUv = gl.getAttribLocation(geomProg, 'a_uv');
  const locColor = gl.getAttribLocation(geomProg, 'a_color');
  gl.enableVertexAttribArray(locPosPx);
  gl.vertexAttribPointer(locPosPx, 2, gl.FLOAT, false, GEOM_STRIDE, 0);
  gl.enableVertexAttribArray(locUv);
  gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, GEOM_STRIDE, 8);
  gl.enableVertexAttribArray(locColor);
  gl.vertexAttribPointer(locColor, 4, gl.FLOAT, false, GEOM_STRIDE, 16);
  gl.bindVertexArray(null);

  // 动态顶点缓冲池（自动扩容，支持数万粒子轨迹）
  let geomArray = new Float32Array(262144);
  let geomFloatCount = 0;

  function ensureGeomCapacity(extraFloats) {
    if (geomFloatCount + extraFloats <= geomArray.length) return;
    let nextLen = geomArray.length * 2;
    while (nextLen < geomFloatCount + extraFloats) nextLen *= 2;
    const next = new Float32Array(nextLen);
    next.set(geomArray.subarray(0, geomFloatCount));
    geomArray = next;
  }

  function pushVertex(x, y, u, v, r, g, b, mode) {
    const idx = geomFloatCount;
    geomArray[idx] = x;
    geomArray[idx + 1] = y;
    geomArray[idx + 2] = u;
    geomArray[idx + 3] = v;
    geomArray[idx + 4] = r;
    geomArray[idx + 5] = g;
    geomArray[idx + 6] = b;
    geomArray[idx + 7] = mode;
    geomFloatCount = idx + 8;
  }

  function pushQuadSegment(x0, y0, w0, r0, g0, b0, x1, y1, w1, r1, g1, b1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) return;
    const nx = -dy / len;
    const ny = dx / len;

    ensureGeomCapacity(6 * 8);
    const ax = x0 + nx * w0, ay = y0 + ny * w0;
    const bx = x0 - nx * w0, by = y0 - ny * w0;
    const cx = x1 + nx * w1, cy = y1 + ny * w1;
    const dxp = x1 - nx * w1, dyp = y1 - ny * w1;

    pushVertex(ax, ay, 0,  1, r0, g0, b0, 0);
    pushVertex(bx, by, 0, -1, r0, g0, b0, 0);
    pushVertex(cx, cy, 1,  1, r1, g1, b1, 0);

    pushVertex(bx, by, 0, -1, r0, g0, b0, 0);
    pushVertex(dxp, dyp, 1, -1, r1, g1, b1, 0);
    pushVertex(cx, cy, 1,  1, r1, g1, b1, 0);
  }

  function pushSprite(cx, cy, rad, r, g, b) {
    ensureGeomCapacity(6 * 8);
    const x0 = cx - rad, y0 = cy - rad;
    const x1 = cx + rad, y1 = cy + rad;
    pushVertex(x0, y0, -1, -1, r, g, b, 1);
    pushVertex(x1, y0,  1, -1, r, g, b, 1);
    pushVertex(x0, y1, -1,  1, r, g, b, 1);

    pushVertex(x0, y1, -1,  1, r, g, b, 1);
    pushVertex(x1, y0,  1, -1, r, g, b, 1);
    pushVertex(x1, y1,  1,  1, r, g, b, 1);
  }

  function pushRect(x, y, w, h, r, g, b) {
    ensureGeomCapacity(6 * 8);
    const x1 = x + w, y1 = y + h;
    pushVertex(x,  y,  0, 0, r, g, b, 2);
    pushVertex(x1, y,  0, 0, r, g, b, 2);
    pushVertex(x,  y1, 0, 0, r, g, b, 2);

    pushVertex(x,  y1, 0, 0, r, g, b, 2);
    pushVertex(x1, y,  0, 0, r, g, b, 2);
    pushVertex(x1, y1, 0, 0, r, g, b, 2);
  }

  function pushTriangle(x1, y1, x2, y2, x3, y3, r, g, b) {
    ensureGeomCapacity(3 * 8);
    pushVertex(x1, y1, 0, 0, r, g, b, 2);
    pushVertex(x2, y2, 0, 0, r, g, b, 2);
    pushVertex(x3, y3, 0, 0, r, g, b, 2);
  }

  // HDR 与多级 Bloom FBO 管理
  let hdrTarget = null;
  let bloomDownTargets = [];
  let bloomUpTargets = [];
  const BLOOM_MIPS = 5;

  function createRenderTarget(w, h, useFloat) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const internalFormat = (useFloat && extColorBufferFloat) ? gl.RGBA16F : gl.RGBA8;
    const type = (useFloat && extColorBufferFloat) ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE && useFloat) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return createRenderTarget(w, h, false);
    }
    return { fbo: fbo, tex: tex, w: w, h: h };
  }

  function destroyTarget(t) {
    if (!t) return;
    gl.deleteFramebuffer(t.fbo);
    gl.deleteTexture(t.tex);
  }

  function rebuildFramebuffers() {
    destroyTarget(hdrTarget);
    for (let i = 0; i < bloomDownTargets.length; i++) destroyTarget(bloomDownTargets[i]);
    for (let i = 0; i < bloomUpTargets.length; i++) destroyTarget(bloomUpTargets[i]);
    bloomDownTargets = [];
    bloomUpTargets = [];

    const fbW = Math.max(2, canvas.width);
    const fbH = Math.max(2, canvas.height);
    hdrTarget = createRenderTarget(fbW, fbH, true);

    let mw = Math.max(2, Math.floor(fbW / 2));
    let mh = Math.max(2, Math.floor(fbH / 2));
    for (let i = 0; i < BLOOM_MIPS; i++) {
      bloomDownTargets.push(createRenderTarget(mw, mh, true));
      bloomUpTargets.push(createRenderTarget(mw, mh, true));
      mw = Math.max(2, Math.floor(mw / 2));
      mh = Math.max(2, Math.floor(mh / 2));
    }
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    generateCityAndStars();
    rebuildFramebuffers();
  }

  window.addEventListener('resize', resize);
  resize();

  // ============================================================================
  // 交互控制
  // ============================================================================
  function launchFirework(x, y) {
    ensureAudio();
    if (!bgmStarted && BGM_TRACKS[bgmIdx].src) {
      syncBgmPlayback();
    }
    rockets.push(new Rocket(x, y));
    launchedCount += 1;
    if (hintEl && !hintEl.classList.contains('hidden')) {
      hintEl.classList.add('hidden');
    }
  }

  // 自动随机烟花表演模式（有单发、双响和三连齐射的节奏变化）
  function scheduleNextShowLaunch() {
    if (!showEnabled) return;
    const delayMs = 680 + Math.random() * 1250;
    nextShowTimer = setTimeout(function () {
      if (!showEnabled) return;
      const r = Math.random();
      const burstCount = r < 0.62 ? 1 : (r < 0.89 ? 2 : 3);
      for (let i = 0; i < burstCount; i++) {
        setTimeout(function () {
          if (!showEnabled) return;
          const rx = width * (0.14 + Math.random() * 0.72);
          const ry = height * (0.18 + Math.random() * 0.34);
          launchFirework(rx, ry);
        }, i * (180 + Math.random() * 180));
      }
      scheduleNextShowLaunch();
    }, delayMs);
  }

  // 同时兼容手机多点触控与桌面端鼠标左键点击（触摸顶部区域唤出菜单栏）
  if (window.PointerEvent) {
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (e.clientY <= 120) {
        showHudTemporarily();
        return;
      }
      launchFirework(e.clientX, e.clientY);
    }, { passive: false });
  } else {
    canvas.addEventListener('touchstart', function (e) {
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.clientY <= 120) {
          showHudTemporarily();
          continue;
        }
        launchFirework(t.clientX, t.clientY);
      }
    }, { passive: false });
    canvas.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      if (e.clientY <= 120) {
        showHudTemporarily();
        return;
      }
      launchFirework(e.clientX, e.clientY);
    });
  }

  soundToggleEl.addEventListener('click', function (e) {
    e.stopPropagation();
    showHudTemporarily();
    soundEnabled = !soundEnabled;
    soundToggleEl.textContent = soundEnabled ? '🔊 音效: 开' : '🔇 音效: 关';
  });

  bloomToggleEl.addEventListener('click', function (e) {
    e.stopPropagation();
    showHudTemporarily();
    bloomEnabled = !bloomEnabled;
    bloomToggleEl.textContent = bloomEnabled ? '✨ 泛光: 开' : '✨ 泛光: 关';
  });

  skyToggleEl.addEventListener('click', function (e) {
    e.stopPropagation();
    showHudTemporarily();
    skyThemeIdx = (skyThemeIdx + 1) % SKY_THEMES.length;
    skyToggleEl.textContent = `🌌 天空: ${SKY_THEMES[skyThemeIdx].label}`;
  });

  bgmToggleEl.addEventListener('click', function (e) {
    e.stopPropagation();
    showHudTemporarily();
    bgmIdx = (bgmIdx + 1) % BGM_TRACKS.length;
    bgmToggleEl.textContent = `🎵 音乐: ${BGM_TRACKS[bgmIdx].label}`;
    syncBgmPlayback();
  });

  showToggleEl.addEventListener('click', function (e) {
    e.stopPropagation();
    showHudTemporarily();
    showEnabled = !showEnabled;
    showToggleEl.textContent = showEnabled ? '🎆 表演: 开' : '🎆 表演: 关';
    showToggleEl.classList.toggle('active', showEnabled);
    if (showEnabled) {
      // 立即先点燃一发，再进入随机表演节奏
      const rx = width * (0.2 + Math.random() * 0.6);
      const ry = height * (0.2 + Math.random() * 0.28);
      launchFirework(rx, ry);
      scheduleNextShowLaunch();
    } else if (nextShowTimer) {
      clearTimeout(nextShowTimer);
      nextShowTimer = null;
    }
  });

  // ============================================================================
  // 主物理与 GPU 渲染循环
  // ============================================================================
  const lightVec4 = new Float32Array(MAX_LIGHTS * 4);
  const lightColorsVec3 = new Float32Array(MAX_LIGHTS * 3);
  let smokeInstanceData = new Float32Array(256 * 8);

  let lastTime = performance.now();

  function stepPhysics(dt, nowSec) {
    // 1. 处理声波传播倒计时：到达时触发滚雷与镜头冲击波震动
    for (let i = pendingAcoustics.length - 1; i >= 0; i--) {
      const ev = pendingAcoustics[i];
      ev.remainSec -= dt;
      if (ev.remainSec <= 0) {
        if (ev.isSubEmitter) {
          playSubEmitterRumbling(ev.distMeters);
          addCameraShake(0.05);
        } else {
          playThunderSound(ev.distMeters, 1.0);
          // 约 42% 概率在爆炸声响起后随机伴随一阵轻柔的人群欢呼与掌声
          if (Math.random() < 0.42) {
            playCrowdCheer();
          }
          // 柔和的冲击波微震，近处略明显、远处极其克制
          const shock = Math.max(0.14, Math.min(0.42, 165 / Math.max(160, ev.distMeters)));
          addCameraShake(shock);
        }
        pendingAcoustics.splice(i, 1);
      }
    }

    // 2. 镜头震动柔和阻尼衰减（弱化幅度，避免眩晕）
    if (shakeTrauma > 0) {
      shakeTrauma = Math.max(0, shakeTrauma - dt * 2.15);
      shakeTime += dt * 34.0;
      const shakeMag = shakeTrauma * shakeTrauma * 3.8;
      camOffsetX = (Math.sin(shakeTime * 1.13) + 0.45 * Math.cos(shakeTime * 2.41)) * shakeMag;
      camOffsetY = (Math.cos(shakeTime * 1.37) + 0.45 * Math.sin(shakeTime * 2.17)) * shakeMag;
    } else {
      camOffsetX = 0;
      camOffsetY = 0;
    }

    // 3. 更新升空烟花弹
    for (let i = rockets.length - 1; i >= 0; i--) {
      rockets[i].update(dt);
      if (rockets[i].exploded) {
        rockets.splice(i, 1);
      }
    }

    // 4. 更新所有 3D 烟花星体
    for (let i = stars.length - 1; i >= 0; i--) {
      stars[i].update(dt);
      if (stars[i].dead) {
        stars.splice(i, 1);
      }
    }

    // 5. 更新体积烟雾飘散
    for (let i = smokePuffs.length - 1; i >= 0; i--) {
      const s = smokePuffs[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        smokePuffs.splice(i, 1);
        continue;
      }
      s.vx *= Math.exp(-0.35 * dt);
      s.vy *= Math.exp(-0.35 * dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.radius += s.growRate * dt;
    }

    // 6. 更新动态夜空光源列表（供天空染色与烟雾实时照明）
    for (let i = skyLights.length - 1; i >= 0; i--) {
      skyLights[i].intensity -= skyLights[i].decay * dt;
      if (skyLights[i].intensity <= 0.01) {
        skyLights.splice(i, 1);
      }
    }

    // 7. 无操作时随机在夜空划过流星
    nextAmbientMeteorSec -= dt;
    if (nextAmbientMeteorSec <= 0) {
      const fromLeft = Math.random() < 0.55;
      const startX = fromLeft ? width * (0.05 + Math.random() * 0.55) : width * (0.4 + Math.random() * 0.55);
      const startY = height * (0.04 + Math.random() * 0.26);
      const speed = 340 + Math.random() * 220;
      const angle = fromLeft ? (0.34 + Math.random() * 0.28) : (Math.PI - 0.34 - Math.random() * 0.28);
      ambientMeteors.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        maxAge: 0.72 + Math.random() * 0.55,
        tailLen: 78 + Math.random() * 68,
        hue: Math.random() < 0.75 ? [0.82, 0.90, 1.0] : [1.0, 0.88, 0.68]
      });
      nextAmbientMeteorSec = 2.6 + Math.random() * 3.8;
    }

    for (let i = ambientMeteors.length - 1; i >= 0; i--) {
      const m = ambientMeteors[i];
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.age >= m.maxAge) {
        ambientMeteors.splice(i, 1);
      }
    }
  }

  function packActiveLights() {
    // 收集当前最亮的最多 16 个光源（包含爆炸主光源 + 正在高强度爆闪的星团代表）
    const active = skyLights.slice();
    if (active.length < MAX_LIGHTS && stars.length > 0) {
      const stride = Math.max(1, Math.floor(stars.length / 10));
      for (let i = 0; i < stars.length && active.length < MAX_LIGHTS; i += stride) {
        const st = stars[i];
        const lifeRatio = 1.0 - st.age / st.maxAge;
        if (lifeRatio > 0.25) {
          const lastPt = st.history[st.history.length - 1];
          active.push({
            x: lastPt.sx,
            y: lastPt.sy,
            rgb: st.rgb,
            intensity: 0.28 * lifeRatio,
            radius: 210
          });
        }
      }
    }

    active.sort(function (a, b) { return b.intensity - a.intensity; });
    const count = Math.min(MAX_LIGHTS, active.length);
    for (let i = 0; i < count; i++) {
      const L = active[i];
      lightVec4[i * 4] = L.x;
      lightVec4[i * 4 + 1] = L.y;
      lightVec4[i * 4 + 2] = L.intensity;
      lightVec4[i * 4 + 3] = L.radius;

      lightColorsVec3[i * 3] = L.rgb[0];
      lightColorsVec3[i * 3 + 1] = L.rgb[1];
      lightColorsVec3[i * 3 + 2] = L.rgb[2];
    }
    return count;
  }

  function renderFrame(nowSec) {
    const lightCount = packActiveLights();

    // ================= 1. 渲染到浮点 HDR 帧缓冲 =================
    gl.bindFramebuffer(gl.FRAMEBUFFER, hdrTarget.fbo);
    gl.viewport(0, 0, hdrTarget.w, hdrTarget.h);
    gl.disable(gl.BLEND);

    // 1A. 多主题夜空 + 动态极光/星云 + 烟花实时染色
    gl.useProgram(skyProg);
    gl.uniform2f(gl.getUniformLocation(skyProg, 'u_res'), width, height);
    gl.uniform1f(gl.getUniformLocation(skyProg, 'u_time'), nowSec);
    gl.uniform1i(gl.getUniformLocation(skyProg, 'u_skyTheme'), SKY_THEMES[skyThemeIdx].id);
    gl.uniform1i(gl.getUniformLocation(skyProg, 'u_lightCount'), lightCount);
    if (lightCount > 0) {
      gl.uniform4fv(gl.getUniformLocation(skyProg, 'u_lights'), lightVec4);
      gl.uniform3fv(gl.getUniformLocation(skyProg, 'u_lightColors'), lightColorsVec3);
    }
    gl.bindVertexArray(quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 1B. 夜空微弱繁星（加法混合）
    geomFloatCount = 0;
    for (let i = 0; i < nightStars.length; i++) {
      const ns = nightStars[i];
      const tw = ns.bright * (0.65 + 0.35 * Math.sin(nowSec * 1.9 + ns.phase));
      pushSprite(ns.x, ns.y, ns.size * 1.6, tw * 0.75, tw * 0.85, tw * 1.0);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (geomFloatCount > 0) {
      gl.useProgram(geomProg);
      gl.uniform2f(gl.getUniformLocation(geomProg, 'u_res'), width, height);
      gl.bindVertexArray(geomVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, geomBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geomArray.subarray(0, geomFloatCount), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, geomFloatCount / 8);
    }

    // 1C. 体积烟雾团被周围烟花动态照亮（预乘 Alpha 混合）
    if (smokePuffs.length > 0) {
      if (smokePuffs.length * 8 > smokeInstanceData.length) {
        smokeInstanceData = new Float32Array(smokePuffs.length * 16);
      }
      let sCount = 0;
      for (let i = 0; i < smokePuffs.length; i++) {
        const s = smokePuffs[i];
        const p = s.age / s.maxAge;
        const fadeIn = Math.min(1.0, p / 0.08);
        const fadeOut = Math.pow(1.0 - p, 1.5);
        const alpha = s.density * fadeIn * fadeOut;
        if (alpha <= 0.003) continue;

        const base = sCount * 8;
        smokeInstanceData[base] = s.x;
        smokeInstanceData[base + 1] = s.y;
        smokeInstanceData[base + 2] = s.radius;
        smokeInstanceData[base + 3] = alpha;
        smokeInstanceData[base + 4] = i;
        smokeInstanceData[base + 5] = s.selfRgb[0];
        smokeInstanceData[base + 6] = s.selfRgb[1];
        smokeInstanceData[base + 7] = s.selfRgb[2];
        sCount++;
      }

      if (sCount > 0) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(smokeProg);
        gl.uniform2f(gl.getUniformLocation(smokeProg, 'u_res'), width, height);
        gl.uniform1i(gl.getUniformLocation(smokeProg, 'u_lightCount'), lightCount);
        if (lightCount > 0) {
          gl.uniform4fv(gl.getUniformLocation(smokeProg, 'u_lights'), lightVec4);
          gl.uniform3fv(gl.getUniformLocation(smokeProg, 'u_lightColors'), lightColorsVec3);
        }
        gl.bindVertexArray(smokeVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, smokeInstBuf);
        gl.bufferData(gl.ARRAY_BUFFER, smokeInstanceData.subarray(0, sCount * 8), gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, sCount);
      }
    }

    // 1D. HDR 加法发光：自然流星 + 升空淡轨迹 + 过去 0.17~0.46 秒运动拖尾 + 峰值 16.0 发光核心
    geomFloatCount = 0;

    // 静谧夜空中随机划过的流星
    for (let i = 0; i < ambientMeteors.length; i++) {
      const m = ambientMeteors[i];
      const p = m.age / m.maxAge;
      const env = Math.sin(Math.min(1, p) * Math.PI);
      const spd = Math.hypot(m.vx, m.vy) || 1;
      const tx = m.x - (m.vx / spd) * m.tailLen * (0.6 + 0.4 * env);
      const ty = m.y - (m.vy / spd) * m.tailLen * (0.6 + 0.4 * env);
      const bright = env * 2.1;
      pushQuadSegment(
        tx, ty, 0.5,
        0, 0, 0,
        m.x, m.y, 1.85,
        m.hue[0] * bright, m.hue[1] * bright, m.hue[2] * bright
      );
      pushSprite(m.x, m.y, 4.2 * (0.7 + 0.3 * env), m.hue[0] * bright * 1.4, m.hue[1] * bright * 1.4, m.hue[2] * bright * 1.4);
    }

    // 极淡升空引线轨迹
    for (let i = 0; i < rockets.length; i++) {
      const rk = rockets[i];
      const hist = rk.history;
      for (let j = 1; j < hist.length; j++) {
        const t0 = (j - 1) / hist.length;
        const t1 = j / hist.length;
        const c = rk.chem.primary;
        const e0 = t0 * 0.22;
        const e1 = t1 * 0.22;
        pushQuadSegment(
          hist[j - 1].sx, hist[j - 1].sy, 0.7 + t0 * 0.8,
          (c[0] * 0.5 + 0.5) * e0, (c[1] * 0.5 + 0.5) * e0, (c[2] * 0.5 + 0.5) * e0,
          hist[j].sx, hist[j].sy, 0.7 + t1 * 0.8,
          (c[0] * 0.5 + 0.5) * e1, (c[1] * 0.5 + 0.5) * e1, (c[2] * 0.5 + 0.5) * e1
        );
      }
      const pulse = rk.isHovering ? (0.55 + 0.40 * Math.sin(rk.pauseElapsed * 22.0)) : 0.65;
      pushSprite(rk.x, rk.y, 3.6, 0.9 * pulse, 0.85 * pulse, 0.75 * pulse);
    }

    // 烟花火星历史拖尾与高动态范围核心（光叠光，越叠越亮）
    for (let i = 0; i < stars.length; i++) {
      const st = stars[i];
      const lifeRatio = Math.max(0, 1.0 - st.age / st.maxAge);
      const hdrCol = evaluateParticleHDRColor(
        st.rgb,
        lifeRatio,
        st.peakHDR,
        st.strobeSeed,
        st.canStrobe,
        st.age
      );

      const hist = st.history;
      const n = hist.length;
      if (n > 1) {
        for (let j = 1; j < n; j++) {
          const f0 = (j - 1) / (n - 1);
          const f1 = j / (n - 1);
          // 尾端渐细且温度冷却偏暖红，头部炽亮
          const tailFade0 = f0 * f0 * 0.55;
          const tailFade1 = f1 * f1 * 0.65;
          const p0 = hist[j - 1];
          const p1 = hist[j];
          const w0 = Math.max(0.45, st.size * p0.scale * (0.18 + 0.72 * f0));
          const w1 = Math.max(0.55, st.size * p1.scale * (0.18 + 0.72 * f1));

          pushQuadSegment(
            p0.sx, p0.sy, w0,
            hdrCol.r * tailFade0, hdrCol.g * tailFade0 * (0.55 + 0.45 * f0), hdrCol.b * tailFade0 * (0.4 + 0.6 * f0),
            p1.sx, p1.sy, w1,
            hdrCol.r * tailFade1, hdrCol.g * tailFade1 * (0.55 + 0.45 * f1), hdrCol.b * tailFade1 * (0.4 + 0.6 * f1)
          );
        }
      }

      // 头部高动态范围核心与爆闪十字衍射星芒
      const head = hist[n - 1];
      const perspectiveBright = Math.max(0.45, Math.min(1.4, head.scale));
      const headRad = Math.max(1.4, st.size * head.scale * (1.55 + hdrCol.strobeSpike * 1.1));
      const hr = hdrCol.r * perspectiveBright;
      const hg = hdrCol.g * perspectiveBright;
      const hb = hdrCol.b * perspectiveBright;
      pushSprite(head.sx, head.sy, headRad, hr, hg, hb);

      if (hdrCol.strobeSpike > 0.25) {
        const spikeLen = headRad * (2.6 + hdrCol.strobeSpike * 2.2);
        const sr = hr * 0.55, sg = hg * 0.55, sb = hb * 0.55;
        pushQuadSegment(head.sx - spikeLen, head.sy, 0.9, 0, 0, 0, head.sx, head.sy, 1.3, sr, sg, sb);
        pushQuadSegment(head.sx, head.sy, 1.3, sr, sg, sb, head.sx + spikeLen, head.sy, 0.9, 0, 0, 0);
        pushQuadSegment(head.sx, head.sy - spikeLen, 0.9, 0, 0, 0, head.sx, head.sy, 1.3, sr, sg, sb);
        pushQuadSegment(head.sx, head.sy, 1.3, sr, sg, sb, head.sx, head.sy + spikeLen, 0.9, 0, 0, 0);
      }
    }

    gl.blendFunc(gl.ONE, gl.ONE);
    if (geomFloatCount > 0) {
      gl.useProgram(geomProg);
      gl.uniform2f(gl.getUniformLocation(geomProg, 'u_res'), width, height);
      gl.bindVertexArray(geomVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, geomBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geomArray.subarray(0, geomFloatCount), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, geomFloatCount / 8);
    }

    // 1E. 随天空主题切换的专属前景剪影（在 Bloom 前写入 HDR 缓冲，使天际强泛光自然包裹边缘！）
    geomFloatCount = 0;
    const themeId = SKY_THEMES[skyThemeIdx].id;
    pushRect(-20, height - 10, width + 40, 24, 0.002, 0.004, 0.010);

    if (themeId === 1) {
      // 极光翠：层叠雪山峰峦 + 针叶松林剪影
      const peaks = 7;
      for (let i = 0; i < peaks; i++) {
        const px = (i / (peaks - 1)) * width;
        const pw = width * (0.28 + (i % 3) * 0.08);
        const ph = height * (0.095 + ((i * 37) % 11) * 0.008);
        pushTriangle(px - pw * 0.65, height, px, height - ph, px + pw * 0.65, height, 0.003, 0.010, 0.022);
      }
      const treeStep = Math.max(20, width / 38);
      for (let tx = -10; tx < width + 20; tx += treeStep) {
        const seed = Math.abs(Math.sin(tx * 0.13));
        const th = height * (0.032 + seed * 0.038);
        const tw = 11 + seed * 9;
        pushTriangle(tx - tw, height, tx, height - th, tx + tw, height, 0.001, 0.006, 0.012);
        pushTriangle(tx - tw * 0.72, height - th * 0.35, tx, height - th * 1.18, tx + tw * 0.72, height - th * 0.35, 0.001, 0.006, 0.012);
      }
      // 山脚小屋暖黄灯光
      pushRect(width * 0.22, height - 20, 4, 4, 0.75, 0.52, 0.22);
      pushRect(width * 0.74, height - 18, 4, 4, 0.75, 0.52, 0.22);
    } else if (themeId === 2) {
      // 星云紫：远山起伏 + 奇幻尖顶城堡剪影
      for (let i = 0; i < 6; i++) {
        const hx = (i / 5) * width;
        const hw = width * 0.34;
        const hh = height * (0.055 + ((i * 19) % 5) * 0.01);
        pushTriangle(hx - hw, height, hx, height - hh, hx + hw, height, 0.008, 0.003, 0.020);
      }
      const ccx = width * 0.5;
      const baseH = height * 0.085;
      const cw = Math.min(260, width * 0.42);
      // 主城墙与中央主塔
      pushRect(ccx - cw * 0.5, height - baseH, cw, baseH + 10, 0.004, 0.002, 0.012);
      pushRect(ccx - cw * 0.14, height - baseH * 1.95, cw * 0.28, baseH * 1.15, 0.004, 0.002, 0.012);
      pushTriangle(ccx - cw * 0.18, height - baseH * 1.95, ccx, height - baseH * 2.65, ccx + cw * 0.18, height - baseH * 1.95, 0.004, 0.002, 0.012);
      // 左右对称尖塔
      const towerOffsets = [-0.42, -0.26, 0.26, 0.42];
      for (let t = 0; t < towerOffsets.length; t++) {
        const tx = ccx + cw * towerOffsets[t];
        const th = baseH * (t === 0 || t === 3 ? 1.45 : 1.72);
        const tw = cw * 0.075;
        pushRect(tx - tw, height - th, tw * 2, th + 10, 0.004, 0.002, 0.012);
        pushTriangle(tx - tw * 1.35, height - th, tx, height - th - baseH * 0.52, tx + tw * 1.35, height - th, 0.004, 0.002, 0.012);
        pushRect(tx - 2, height - th + 14, 4, 6, 0.88, 0.62, 0.28);
      }
      // 主塔暖光拱窗
      pushRect(ccx - 3, height - baseH * 1.65, 6, 9, 0.92, 0.68, 0.30);
      pushRect(ccx - 12, height - baseH * 0.72, 5, 8, 0.78, 0.55, 0.25);
      pushRect(ccx + 7, height - baseH * 0.72, 5, 8, 0.78, 0.55, 0.25);
    } else if (themeId === 3) {
      // 暮色金：烟波丘陵 + 东方飞檐亭台楼阁剪影
      for (let i = 0; i < 6; i++) {
        const hx = (i / 5) * width;
        const hw = width * 0.36;
        const hh = height * (0.048 + ((i * 23) % 5) * 0.011);
        pushTriangle(hx - hw, height, hx, height - hh, hx + hw, height, 0.016, 0.008, 0.006);
      }
      const pagPositions = [width * 0.24, width * 0.76];
      for (let p = 0; p < pagPositions.length; p++) {
        const px = pagPositions[p];
        const tiers = p === 0 ? 3 : 2;
        const baseW = p === 0 ? 52 : 68;
        let curY = height - 10;
        for (let tr = 0; tr < tiers; tr++) {
          const tw = baseW * Math.pow(0.76, tr);
          const th = 22 - tr * 3;
          // 阁身
          pushRect(px - tw * 0.42, curY - th, tw * 0.84, th + 2, 0.008, 0.004, 0.004);
          // 暖红灯笼微光
          pushRect(px - 2, curY - th * 0.55, 4, 5, 0.95, 0.45, 0.14);
          // 飞檐屋顶
          pushTriangle(px - tw * 0.78, curY - th + 3, px, curY - th - 11, px + tw * 0.78, curY - th + 3, 0.008, 0.004, 0.004);
          curY -= th + 7;
        }
        // 宝顶
        pushRect(px - 1.2, curY - 12, 2.4, 14, 0.008, 0.004, 0.004);
      }
    } else if (themeId === 4) {
      // 静谧黑：平静海平面 + 礁石岬角 + 微光灯塔剪影
      pushRect(-20, height - 26, width + 40, 32, 0.0005, 0.001, 0.003);
      const lx = width * 0.76;
      // 礁石岛
      pushTriangle(lx - 78, height, lx - 12, height - 42, lx + 82, height, 0.001, 0.001, 0.002);
      // 灯塔塔身
      pushRect(lx - 8, height - 112, 16, 78, 0.002, 0.002, 0.004);
      pushTriangle(lx - 13, height - 112, lx, height - 128, lx + 13, height - 112, 0.002, 0.002, 0.004);
      // 柔和琥珀灯塔航标光
      pushRect(lx - 5, height - 114, 10, 7, 1.35, 0.98, 0.48);
      // 海面轻微倒影光点
      pushRect(lx - 4, height - 18, 8, 2, 0.45, 0.34, 0.16);
      pushRect(lx - 7, height - 11, 14, 2, 0.28, 0.20, 0.10);
    } else {
      // 深邃蓝（默认）：经典城市高楼天际线剪影
      for (let i = 0; i < cityBuildings.length; i++) {
        const b = cityBuildings[i];
        const by = height - b.h;
        const sr = b.layer === 0 ? 0.005 : 0.002;
        const sg = b.layer === 0 ? 0.011 : 0.004;
        const sb = b.layer === 0 ? 0.028 : 0.011;

        pushRect(b.x, by, b.w, b.h + 10, sr, sg, sb);
        if (b.hasStep) {
          const sx = b.x + (b.w - b.stepW) * 0.5;
          pushRect(sx, by - b.stepH, b.stepW, b.stepH + 2, sr, sg, sb);
        }
        if (b.hasSpire) {
          const topY = b.hasStep ? by - b.stepH : by;
          pushRect(b.x + b.w * 0.5 - 1.1, topY - b.spireH, 2.2, b.spireH + 2, sr, sg, sb);
        }

        for (let w = 0; w < b.windows.length; w++) {
          const win = b.windows[w];
          const lum = b.layer === 1 ? 0.42 : 0.20;
          pushRect(
            win.wx,
            win.wy,
            win.ww,
            win.wh,
            lum * (1.0 + win.warmth * 0.2),
            lum * (0.72 + win.warmth * 0.15),
            lum * 0.35
          );
        }
      }
    }

    gl.disable(gl.BLEND);
    if (geomFloatCount > 0) {
      gl.useProgram(geomProg);
      gl.uniform2f(gl.getUniformLocation(geomProg, 'u_res'), width, height);
      gl.bindVertexArray(geomVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, geomBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geomArray.subarray(0, geomFloatCount), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, geomFloatCount / 8);
    }

    // ================= 2. 04 泛光 BLOOM：提取高光 -> 多级降采样模糊 -> 层层叠回 =================
    if (bloomEnabled) {
      gl.bindVertexArray(quadVao);

      // 2A. 提取超过 1.0 的 HDR 高光到第 0 级 Mip
      const mip0 = bloomDownTargets[0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, mip0.fbo);
      gl.viewport(0, 0, mip0.w, mip0.h);
      gl.useProgram(bloomPrefilterProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, hdrTarget.tex);
      gl.uniform1i(gl.getUniformLocation(bloomPrefilterProg, 'u_tex'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // 2B. 逐级降采样模糊（1/2 -> 1/4 -> 1/8 -> 1/16 -> 1/32）
      gl.useProgram(bloomDownProg);
      gl.uniform1i(gl.getUniformLocation(bloomDownProg, 'u_tex'), 0);
      const locDownTexel = gl.getUniformLocation(bloomDownProg, 'u_texelSize');
      for (let i = 1; i < BLOOM_MIPS; i++) {
        const prev = bloomDownTargets[i - 1];
        const dst = bloomDownTargets[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.bindTexture(gl.TEXTURE_2D, prev.tex);
        gl.uniform2f(locDownTexel, 1.0 / prev.w, 1.0 / prev.h);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 2C. 逐级升采样帐篷模糊并累加回上一级，形成宽广柔和的光晕溢出
      gl.useProgram(bloomUpProg);
      gl.uniform1i(gl.getUniformLocation(bloomUpProg, 'u_tex'), 0);
      const locUpTexel = gl.getUniformLocation(bloomUpProg, 'u_texelSize');
      const locUpWeight = gl.getUniformLocation(bloomUpProg, 'u_weight');

      let currentLowTex = bloomDownTargets[BLOOM_MIPS - 1].tex;
      let currentLowW = bloomDownTargets[BLOOM_MIPS - 1].w;
      let currentLowH = bloomDownTargets[BLOOM_MIPS - 1].h;

      for (let i = BLOOM_MIPS - 2; i >= 0; i--) {
        const dst = bloomUpTargets[i];
        const high = bloomDownTargets[i];

        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.disable(gl.BLEND);

        // 先画本级高分辨率高光
        gl.bindTexture(gl.TEXTURE_2D, high.tex);
        gl.uniform2f(locUpTexel, 0.0, 0.0);
        gl.uniform1f(locUpWeight, 0.58);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        // 再把下一级更宽的模糊泛光按衰减权重加法叠回去
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindTexture(gl.TEXTURE_2D, currentLowTex);
        gl.uniform2f(locUpTexel, 1.0 / currentLowW, 1.0 / currentLowH);
        gl.uniform1f(locUpWeight, 0.72);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        currentLowTex = dst.tex;
        currentLowW = dst.w;
        currentLowH = dst.h;
      }
      gl.disable(gl.BLEND);
    }

    // ================= 3. 合成到屏幕：HDR + Bloom + 镜头震动 + ACES 色调映射 =================
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);

    gl.useProgram(compositeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, hdrTarget.tex);
    gl.uniform1i(gl.getUniformLocation(compositeProg, 'u_hdrTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomEnabled ? bloomUpTargets[0].tex : hdrTarget.tex);
    gl.uniform1i(gl.getUniformLocation(compositeProg, 'u_bloomTex'), 1);

    gl.uniform1f(gl.getUniformLocation(compositeProg, 'u_bloomStrength'), bloomEnabled ? 0.45 : 0.0);
    gl.uniform2f(
      gl.getUniformLocation(compositeProg, 'u_shakeUv'),
      camOffsetX / Math.max(1, width),
      camOffsetY / Math.max(1, height)
    );

    gl.bindVertexArray(quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function animate(nowMs) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
    lastTime = nowMs;

    stepPhysics(dt, nowMs / 1000);
    renderFrame(nowMs / 1000);
  }

  requestAnimationFrame(animate);
})();
