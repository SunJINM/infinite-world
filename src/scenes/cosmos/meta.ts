import { defineScene } from '../types';
import shaderSource from './shader.glsl';

export default defineScene({
  id: 'cosmos',
  name: 'Cosmos',
  complexityClass: 'medium',
  preferredTransitions: ['vortex', 'dissolve'],
  shaderSource,
});
