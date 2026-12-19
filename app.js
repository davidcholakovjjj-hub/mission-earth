const CAMS = ['CHASE', 'COCKPIT', 'ORBIT'];
const VAULT_CODE = '472916';

const state = {
  lessons: [],
  currentIndex: 0,
  isSubMission: false,
  camIndex: 0,
  hardcore: false,
  score: 0,
  secondsLeft: 600,
  selectedOption: null,
  completed: new Set(),
  digits: Array(6).fill('_'),
  keys: {},
  pos: { x: 0, z: 0, boom: 0 },
  gpuReady: false,
  device: null,
  context: null,
  pipeline: null,
  uniformBuf: null,
  bindGroup: null,
  ctx2d: null,
  startTime: performance.now()
};

const $ = (id) => document.getElementById(id);

async function init() {
  const res = await fetch('./data/lessons.json');
  const payload = await res.json();
  state.lessons = payload.lessons;

  bindEvents();
  await initRenderer();
  renderChapters();
  renderMission();
  requestAnimationFrame(loop);
}

function bindEvents() {
  $('camBtn').addEventListener('click', cycleCamera);
  $('hcBtn').addEventListener('click', toggleHardcore);
  $('switchPhaseBtn').addEventListener('click', toggleSubMission);
  $('boomTestBtn').addEventListener('click', () => triggerImpact('Тестов сблъсък в наземния сектор.', -15, false));
  $('verifyBtn').addEventListener('click', verifyAnswer);
  $('nextBtn').addEventListener('click', () => {
    state.isSubMission = false;
    state.currentIndex = (state.currentIndex + 1) % state.lessons.length;
    state.selectedOption = null;
    state.secondsLeft = 600;
    renderChapters();
    renderMission();
  });
  $('vaultBtn').addEventListener('click', checkVault);

  window.addEventListener('keydown', (e) => {
    state.keys[e.code] = true;
    if (e.code === 'KeyC') cycleCamera();
  });
  window.addEventListener('keyup', (e) => { state.keys[e.code] = false; });
}

function cycleCamera() {
  state.camIndex = (state.camIndex + 1) % CAMS.length;
  const mode = CAMS[state.camIndex];
  $('camBadge').textContent = `КАМЕРА: ${mode}`;
  $('cockpitOverlay').classList.toggle('on', mode === 'COCKPIT');
}

function toggleHardcore() {
  state.hardcore = !state.hardcore;
  $('hcBtn').textContent = `ХАРДКОР: ${state.hardcore ? 'ВКЛ.' : 'ИЗКЛ.'}`;
}

function toggleSubMission() {
  state.isSubMission = !state.isSubMission;
  state.secondsLeft = 600;
  state.selectedOption = null;
  renderMission();
}

function renderChapters() {
  $('chapterList').innerHTML = state.lessons.map((item, idx) => `
    <div class="chapter-item ${idx === state.currentIndex ? 'active' : ''} ${state.completed.has(item.id) ? 'done' : ''}" data-idx="${idx}">
      ${String(idx + 1).padStart(2, '0')}. ${item.topic} — ${item.title}
    </div>
  `).join('');

  [...$('chapterList').children].forEach((el) => {
    el.addEventListener('click', () => {
      state.currentIndex = Number(el.dataset.idx);
      state.isSubMission = false;
      state.selectedOption = null;
      state.secondsLeft = 600;
      renderChapters();
      renderMission();
    });
  });
}

function renderMission() {
  const item = state.lessons[state.currentIndex];
  const block = state.isSubMission ? item.subMission : item.mainMission;

  $('missionKicker').textContent = `${item.topic.toUpperCase()} · ${state.isSubMission ? 'ПОДМИСИЯ (ПРОДЪЛЖЕНИЕ ~10 МИН)' : 'ОСНОВНА МИСИЯ (~10 МИН)'}`;
  $('missionTitle').textContent = block.title;
  $('storyText').textContent = block.story;
  $('lessonBox').innerHTML = `<strong>Урок (8. клас):</strong> ${item.summary}`;
  $('quizBox').innerHTML = `
    <div><strong>Оперативна задача:</strong> ${block.question}</div>
    <div class="options">
      ${block.options.map((opt, i) => `
        <button class="opt ${state.selectedOption === i ? 'selected' : ''}" data-opt="${i}">${opt}</button>
      `).join('')}
    </div>
  `;
  $('switchPhaseBtn').textContent = state.isSubMission ? 'Обратно към мисия' : 'Продължение: подмисия';
  $('feedback').textContent = '';
  $('feedback').className = 'msg';

  [...document.querySelectorAll('.opt')].forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedOption = Number(btn.dataset.opt);
      renderMission();
    });
  });
}

function triggerImpact(text, delta, resetMission) {
  state.pos.boom = 1.0;
  state.score = Math.max(0, state.score + delta);
  $('scoreBadge').textContent = `${state.score} точки`;
  $('damageFlash').style.opacity = '0.95';
  setTimeout(() => { $('damageFlash').style.opacity = '0'; }, 140);
  $('feedback').textContent = text;
  $('feedback').className = 'msg bad';
  if (resetMission) {
    state.selectedOption = null;
    state.secondsLeft = 600;
    renderMission();
  }
}

function verifyAnswer() {
  const item = state.lessons[state.currentIndex];
  const block = state.isSubMission ? item.subMission : item.mainMission;
  if (state.selectedOption === null) {
    $('feedback').textContent = 'Изберете отговор преди потвърждение.';
    $('feedback').className = 'msg bad';
    return;
  }

  if (state.selectedOption === block.answer) {
    state.completed.add(item.id);
    const slot = state.currentIndex % 6;
    state.digits[slot] = VAULT_CODE[slot];
    state.score += state.isSubMission ? 200 : 150;
    $('scoreBadge').textContent = `${state.score} точки`;
    $('vaultSlots').textContent = state.digits.join(' ');
    $('feedback').textContent = `Секторът е обезопасен. Отключена цифра за сейфа: ${VAULT_CODE[slot]}.`;
    $('feedback').className = 'msg ok';
    renderChapters();
  } else {
    triggerImpact(
      state.hardcore
        ? 'Хардкор провал! Секторът се нулира.'
        : 'Грешен анализ! Екшън удар по корпуса.',
      state.hardcore ? -120 : -35,
      state.hardcore
    );
  }
}

function checkVault() {
  const val = $('vaultInput').value.trim();
  if (val === VAULT_CODE) {
    state.score += 1000;
    $('scoreBadge').textContent = `${state.score} точки`;
    $('vaultMsg').textContent = 'Сейф 472916 е отключен! Еко-мрежата е спасена.';
    $('vaultMsg').className = 'msg ok';
  } else {
    triggerImpact('Грешен код за сейфа.', -50, false);
    $('vaultMsg').textContent = 'Невалиден код.';
    $('vaultMsg').className = 'msg bad';
  }
}

async function initRenderer() {
  const canvas = $('worldCanvas');
  canvas.width = canvas.clientWidth || 900;
  canvas.height = canvas.clientHeight || 360;
  state.ctx2d = canvas.getContext('2d');

  if (!navigator.gpu) {
    $('gpuBadge').textContent = 'ЕНДЖИН: 2D FALLBACK';
    return;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('no adapter');
    const device = await adapter.requestDevice();
    device.addEventListener('uncapturederror', () => { state.gpuReady = false; });
    const context = canvas.getContext('webgpu');
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });

    const module = device.createShaderModule({
      code: `
        struct Uniforms { time: f32, boom: f32, x: f32, z: f32, cam: f32, pad0: f32, pad1: f32, pad2: f32 };
        @group(0) @binding(0) var<uniform> u: Uniforms;
        struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
        @vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
          var p = array<vec2f,3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
          var o: Out; o.pos = vec4f(p[i], 0.0, 1.0); o.uv = p[i]; return o;
        }
        @fragment fn fs(in: Out) -> @location(0) vec4f {
          let shake = vec2f(sin(u.time*50.0), cos(u.time*57.0)) * u.boom * 0.03;
          let uv = in.uv + shake;
          let horizon = 0.05;
          var col = vec3f(0.03, 0.05, 0.14);
          if (uv.y < horizon) {
            let depth = 0.35 / max(horizon - uv.y, 0.02);
            let gx = abs(fract(uv.x * depth * 0.4 + u.x) - 0.5);
            let gz = abs(fract(depth * 0.35 - u.z) - 0.5);
            let grid = max(smoothstep(0.06, 0.0, gx), smoothstep(0.06, 0.0, gz));
            col = mix(vec3f(0.04, 0.09, 0.12), vec3f(0.0, 0.94, 1.0), grid * 0.7);
          } else {
            let b = step(0.65, fract(uv.x * 5.0 + u.x * 0.3)) * step(uv.y, 0.52);
            col += vec3f(1.0, 0.16, 0.52) * b * 0.45;
          }
          col += vec3f(1.0, 0.2, 0.4) * u.boom * 0.5;
          return vec4f(col, 1.0);
        }
      `
    });

    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'triangle-list' }
    });
    const uniformBuf = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuf } }]
    });

    state.device = device;
    state.context = context;
    state.pipeline = pipeline;
    state.uniformBuf = uniformBuf;
    state.bindGroup = bindGroup;
    state.gpuReady = true;
    $('gpuBadge').textContent = 'ЕНДЖИН: WEBGPU';
  } catch {
    state.gpuReady = false;
    $('gpuBadge').textContent = 'ЕНДЖИН: 2D FALLBACK';
  }
}

let lastFrame = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  state.secondsLeft = Math.max(0, state.secondsLeft - dt);
  const mins = String(Math.floor(state.secondsLeft / 60)).padStart(2, '0');
  const secs = String(Math.floor(state.secondsLeft % 60)).padStart(2, '0');
  $('phaseBadge').textContent = `ФАЗА: ${state.isSubMission ? 'ПОДМИСИЯ' : 'МИСИЯ'} (${mins}:${secs})`;

  const moveX = (state.keys['ArrowRight'] || state.keys['KeyD'] ? 1 : 0) - (state.keys['ArrowLeft'] || state.keys['KeyA'] ? 1 : 0);
  const moveZ = (state.keys['ArrowUp'] || state.keys['KeyW'] ? 1 : 0) - (state.keys['ArrowDown'] || state.keys['KeyS'] ? 1 : 0);
  state.pos.x += moveX * dt * 2.2;
  state.pos.z += (0.8 + moveZ * 2.4) * dt;
  state.pos.boom = Math.max(0, state.pos.boom - dt * 1.4);

  const kmh = Math.round(90 + moveZ * 75 + state.pos.boom * 60);
  $('telemetry').textContent = `КООРДИНАТИ: ${(42.7 + state.pos.z * 0.002).toFixed(2)}°N ${(23.3 + state.pos.x * 0.01).toFixed(2)}°E · СКОРОСТ: ${kmh} км/ч`;

  const elapsed = (now - state.startTime) / 1000;
  if (state.gpuReady) {
    try {
      const data = new Float32Array([elapsed, state.pos.boom, state.pos.x, state.pos.z, state.camIndex, 0, 0, 0]);
      state.device.queue.writeBuffer(state.uniformBuf, 0, data);
      const enc = state.device.createCommandEncoder();
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: state.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }]
      });
      pass.setPipeline(state.pipeline);
      pass.setBindGroup(0, state.bindGroup);
      pass.draw(3);
      pass.end();
      state.device.queue.submit([enc.finish()]);
    } catch {
      state.gpuReady = false;
    }
  } else if (state.ctx2d) {
    const c = state.ctx2d;
    c.fillStyle = '#060c1b';
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.strokeStyle = '#00f0ff';
    c.strokeRect(20, 20, c.canvas.width - 40, c.canvas.height - 40);
  }

  requestAnimationFrame(loop);
}

init();
