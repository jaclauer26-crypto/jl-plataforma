// Páginas de texto (privacidade): só desenha a marca no topo.
import { desenharMarca, acompanharLargura } from './ui.js';
const t = document.getElementById('topo');
desenharMarca(t, 'adm', { href: '/' });
acompanharLargura(() => desenharMarca(t, 'adm', { href: '/', ja: true }));
