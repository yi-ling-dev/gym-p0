import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import * as Icons from '@element-plus/icons-vue'
import 'element-plus/dist/index.css'
import './styles/theme.css'
import App from './App.vue'
import { router } from './router'

// Element Plus 默认英文（分页会显示 Total / page），全局切到中文
dayjs.locale('zh-cn')

const app = createApp(App)
for (const [name, component] of Object.entries(Icons)) app.component(name, component as any)
app.use(createPinia()).use(ElementPlus, { locale: zhCn }).use(router).mount('#app')
