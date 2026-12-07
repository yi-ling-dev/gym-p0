import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import * as Icons from '@element-plus/icons-vue'
import 'element-plus/dist/index.css'
import './styles/theme.css'
import App from './App.vue'
import { router } from './router'

const app = createApp(App)
for (const [name, component] of Object.entries(Icons)) app.component(name, component as any)
app.use(createPinia()).use(ElementPlus).use(router).mount('#app')
