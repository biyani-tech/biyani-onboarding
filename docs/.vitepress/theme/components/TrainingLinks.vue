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
  intern: boolean
  initials: string
  hue: number
  twin: boolean
  haystack: string
}

const { frontmatter } = useData()

const people = ref<Person[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')
const query = ref('')
const team = ref('')
const role = ref<'' | 'staff' | 'intern'>('')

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

// Same colour for everyone in a team, whatever teams the sheet contains.
function hueOf(text: string) {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

function toPeople(data: any): Person[] {
  if (data?.status !== 'ok') throw new Error('sheet not readable')
  const cell = (c: any) => String(c?.v ?? '').trim()
  const list = (data.table.rows as any[])
    .map((row) => {
      const [raw, team, link] = [0, 1, 2].map((i) => cell(row.c?.[i]))
      // The sheet marks interns as "Intern <name>".
      const intern = /^intern\s+/i.test(raw)
      const name = raw.replace(/^intern\s+/i, '')
      return {
        name,
        team,
        link,
        intern,
        initials: name.slice(0, 1).toUpperCase(),
        hue: hueOf(team.toLowerCase()),
        twin: false,
        haystack: `${name} ${team} ${intern ? 'intern' : 'full-time'}`.toLowerCase(),
      }
    })
    // Skips the header row, blank rows, and anything that is not a web link.
    .filter((p) => p.name && /^https?:\/\//i.test(p.link))
    .sort((a, b) => a.name.localeCompare(b.name))

  // Flag people who share a first name, so nobody opens a namesake's link.
  const first = (p: Person) => p.name.toLowerCase().split(/[\s(]/)[0]
  const seen = new Map<string, number>()
  for (const p of list) seen.set(first(p), (seen.get(first(p)) ?? 0) + 1)
  for (const p of list) p.twin = seen.get(first(p))! > 1
  return list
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

const teams = computed(() => {
  const count = new Map<string, number>()
  for (const p of people.value) count.set(p.team, (count.get(p.team) ?? 0) + 1)
  return [...count].sort((a, b) => a[0].localeCompare(b[0])).map(([name, n]) => ({ name, n, hue: hueOf(name.toLowerCase()) }))
})

const words = computed(() => query.value.toLowerCase().split(/\s+/).filter(Boolean))

const results = computed(() =>
  people.value.filter(
    (p) =>
      (!team.value || p.team === team.value) &&
      (!role.value || p.intern === (role.value === 'intern')) &&
      words.value.every((w) => p.haystack.includes(w)),
  ),
)

const filtered = computed(() => !!(query.value.trim() || team.value || role.value))
const only = computed(() => (filtered.value && results.value.length === 1 ? results.value[0] : null))

// Splits a name into plain and matched pieces, so matches can be highlighted.
function pieces(name: string) {
  if (!words.value.length) return [{ text: name, hit: false }]
  const escaped = words.value.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return name
    .split(new RegExp(`(${escaped.join('|')})`, 'gi'))
    .filter(Boolean)
    .map((text) => ({ text, hit: words.value.includes(text.toLowerCase()) }))
}

function reset() {
  query.value = ''
  team.value = ''
  role.value = ''
}

function openOnlyResult() {
  if (only.value) window.open(only.value.link, '_blank', 'noopener')
}

onMounted(load)
</script>

<template>
  <section class="bh-links">
    <div class="bh-links__panel">
      <label class="bh-links__label" for="bh-links-search">Who are you?</label>
      <div class="bh-links__field">
        <svg class="bh-links__icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          id="bh-links-search"
          v-model="query"
          class="bh-links__search"
          type="search"
          placeholder="Type your name…"
          autocomplete="off"
          spellcheck="false"
          :disabled="status !== 'ready'"
          @keydown.enter="openOnlyResult"
        />
      </div>

      <template v-if="status === 'ready'">
        <div class="bh-links__chips" role="group" aria-label="Filter by role">
          <button
            v-for="r in [['', 'Everyone'], ['staff', 'Full-time'], ['intern', 'Interns']]"
            :key="r[0]"
            type="button"
            class="bh-chip"
            :aria-pressed="role === r[0]"
            @click="role = r[0] as any"
          >{{ r[1] }}</button>
        </div>
        <div class="bh-links__chips" role="group" aria-label="Filter by team">
          <button type="button" class="bh-chip" :aria-pressed="team === ''" @click="team = ''">All teams</button>
          <button
            v-for="t in teams"
            :key="t.name"
            type="button"
            class="bh-chip bh-chip--team"
            :style="{ '--hue': t.hue }"
            :aria-pressed="team === t.name"
            @click="team = team === t.name ? '' : t.name"
          ><span class="bh-chip__dot" />{{ t.name }} <span class="bh-chip__n">{{ t.n }}</span></button>
        </div>
      </template>
    </div>

    <p class="bh-links__status" role="status">
      <template v-if="status === 'loading'">Fetching the list…</template>
      <template v-else-if="status === 'error'">
        😕 Could not load the list. Check your internet connection, or ask your trainer for your link.
        <button class="bh-links__retry" type="button" @click="load">Try again</button>
      </template>
      <template v-else-if="!results.length">
        🤔 Nobody matches that. Check the spelling, or ask your trainer.
        <button class="bh-links__retry" type="button" @click="reset">Clear search</button>
      </template>
      <template v-else-if="only">
        🎉 Found you, <strong>{{ only.name }}</strong>? Check the team, then press Enter or click Start.
      </template>
      <template v-else-if="filtered">{{ results.length }} matches. Keep typing to narrow it down.</template>
      <template v-else>👋 {{ people.length }} people, {{ teams.length }} teams. Find yourself below.</template>
    </p>

    <ul v-if="status === 'loading'" class="bh-links__list" aria-hidden="true">
      <li v-for="i in 6" :key="i" class="bh-card bh-card--ghost" />
    </ul>

    <TransitionGroup v-else-if="results.length" tag="ul" name="bh-pop" class="bh-links__list">
      <li
        v-for="p in results"
        :key="p.link"
        :class="['bh-card', { 'bh-card--only': only }]"
        :style="{ '--hue': p.hue }"
      >
        <span class="bh-card__avatar" aria-hidden="true">{{ p.initials }}</span>
        <span class="bh-card__body">
          <span class="bh-card__name">
            <template v-for="(piece, i) in pieces(p.name)" :key="i">
              <mark v-if="piece.hit">{{ piece.text }}</mark>
              <template v-else>{{ piece.text }}</template>
            </template>
          </span>
          <span class="bh-card__tags">
            <span class="bh-tag bh-tag--team">{{ p.team }}</span>
            <span :class="['bh-tag', p.intern ? 'bh-tag--intern' : 'bh-tag--staff']">
              {{ p.intern ? 'Intern' : 'Full-time' }}
            </span>
          </span>
          <span v-if="p.twin" class="bh-card__twin">⚠️ Shared name. Check team and role.</span>
        </span>
        <a class="bh-card__go no-icon" :href="p.link" target="_blank" rel="noopener">
          Start<span class="visually-hidden"> training for {{ p.name }}, {{ p.team }}, {{ p.intern ? 'intern' : 'full-time' }}</span>
          <span aria-hidden="true" class="bh-card__arrow">→</span>
        </a>
      </li>
    </TransitionGroup>
  </section>
</template>
