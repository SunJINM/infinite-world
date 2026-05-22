import { defineScene } from '../types';
import shaderSource from './shader.glsl';

export default defineScene({
  id: 'geometric',
  name: 'Geometric',
  complexityClass: 'light',
  preferredTransitions: ['dissolve', 'tear'],
  shaderSource,
});
