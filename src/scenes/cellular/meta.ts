import { defineScene } from '../types';
import shaderSource from './shader.glsl';

export default defineScene({
  id: 'cellular',
  name: 'Cellular',
  complexityClass: 'medium',
  preferredTransitions: ['dissolve', 'vortex'],
  shaderSource,
});
