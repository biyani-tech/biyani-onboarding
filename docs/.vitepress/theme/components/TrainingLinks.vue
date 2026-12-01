<script setup lang="ts">
// Reads the training-links Google Sheet live, so names and links never sit in
// this (public) repo. The sheet must be shared as "Anyone with the link: Viewer".
// Expected columns: Name | Team | Link. Set the sheet in the page's frontmatter.
import { computed, onMounted, ref } from 'vue'
import { useData } from 'vitepress'

interface Person {
  name: string
  team: string
  link: string
  haystack: string
}

const { frontmatter } = useData()

const people = ref<Person[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')
const query = ref('')

function sheetUrl(extra = '') {
  const gid = frontmatter.value.sheetGid
  return (
    `https://docs.google.com/spreadsheets/d/${frontmatter.value.sheetId}/gviz/tq` +
    `?headers=1&tqx=out:json${extra}` +
    (gid != null ? `&gid=${gid}` : '')
  )
}

async function viaFetch() {
  const res = await fetch(sheetUrl())
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const text = await res.text()
  // The response is JSON wrapped in a function call; keep the object only.
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
}

// Fallback for browsers or networks where the fetch above is blocked.
function viaScript() {
  return new Promise<any>((resolve, reject) => {
    const name = `bhSheet${Date.now()}`
    const script = document.createElement('script')
    const done = () => {
      clearTimeout(timer)
      delete (window as any)[name]
      script.remove()
    }
    const timer = setTimeout(() => {
      done()
      reject(new Error('timeout'))
    }, 15000)
    ;(window as any)[name] = (data: unknown) => {
      done()
      resolve(data)
    }
    script.onerror = () => {
      done()
      reject(new Error('script failed'))
    }
    script.src = sheetUrl(`;responseHandler:${name}`)
    document.head.appendChild(script)
  })
}

function toPeople(data: any): Person[] {
  if (data?.status !== 'ok') throw new Error('sheet not readable')
  const cell = (c: any) => String(c?.v ?? '').trim()
  return (data.table.rows as any[])
    .map((row) => {
      const [name, team, link] = [0, 1, 2].map((i) => cell(row.c?.[i]))
      return { name, team, link, haystack: `${name} ${team}`.toLowerCase() }
    })
    // Skips the header row, blank rows, and anything that is not a web link.
    .filter((p) => p.name && /^https?:\/\//i.test(p.link))
    .sort((a, b) => a.name.localeCompare(b.name))
}

async function load() {
  status.value = 'loading'
  try {
    people.value = toPeople(await viaFetch().catch(viaScript))
    status.value = 'ready'
  } catch {
    status.value = 'error'
  }
}

const results = computed(() => {
  const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
  return people.value.filter((p) => words.every((w) => p.haystack.includes(w)))
})

function openOnlyResult() {
  if (results.value.length === 1) window.open(results.value[0].link, '_blank', 'noopener')
}

onMounted(load)
</script>

<template>
  <section class="bh-links">
    <label class="bh-links__label" for="bh-links-search">Search by your name or team</label>
    <input
      id="bh-links-search"
      v-model="query"
      class="bh-links__search"
      type="search"
      placeholder="Start typing your name…"
      autocomplete="off"
      spellcheck="false"
      :disabled="status !== 'ready'"
      @keydown.enter="openOnlyResult"
    />

    <p class="bh-links__status" role="status">
      <template v-if="status === 'loading'">Loading the list…</template>
      <template v-else-if="status === 'error'">
        Could not load the list. Check your internet connection, or ask your trainer for your link.
        <button class="bh-links__retry" type="button" @click="load">Try again</button>
      </template>
      <template v-else-if="!results.length">
        Nobody matches “{{ query }}”. Check the spelling, or ask your trainer for your link.
      </template>
      <template v-else-if="results.length === 1 && query">
        One match. Press Enter to open it.
      </template>
      <template v-else>{{ results.length }} of {{ people.length }} people</template>
    </p>

    <ul v-if="status === 'ready' && results.length" class="bh-links__list">
      <li v-for="p in results" :key="p.link" class="bh-links__row">
        <span class="bh-links__name">{{ p.name }}</span>
        <span class="bh-links__team">{{ p.team }}</span>
        <a class="bh-btn bh-btn--primary bh-links__go" :href="p.link" target="_blank" rel="noopener">
          Start<span class="visually-hidden"> training for {{ p.name }}</span>
        </a>
      </li>
    </ul>
  </section>
</template>
