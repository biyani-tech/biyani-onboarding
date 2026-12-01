import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import HomeHero from './components/HomeHero.vue'
import Journey from './components/Journey.vue'
import TrainingLinks from './components/TrainingLinks.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('HomeHero', HomeHero)
    app.component('Journey', Journey)
    app.component('TrainingLinks', TrainingLinks)
  },
} satisfies Theme
