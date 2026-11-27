import {
  createInstallController,
  registerServiceWorker,
  showToast,
  storage,
} from '../../shared/pwa.js';

const button = document.getElementById('demo-btn');
const output = document.getElementById('demo-output');

let counter = storage.read('app:counter', 0);

button.addEventListener('click', () => {
  counter += 1;
  output.textContent = `нажатий: ${counter}`;
  storage.write('app:counter', counter);
  showToast('Работает и офлайн');
});

registerServiceWorker({ onUpdate: () => showToast('Обновление готово — перезагрузите') });
createInstallController(document.getElementById('install-btn'));
