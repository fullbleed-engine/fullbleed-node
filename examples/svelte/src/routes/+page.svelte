<script lang="ts">
  import { resolve } from '$app/paths';
  import ProgramSheet from '../lib/Program.svelte';
  import css from '../lib/program.css?raw';
  import { initial, parseProgram, slots } from '../lib/program';
  import './editor.css';

  const hosted = import.meta.env.MODE === 'pages';
  let draft = $state(initial());
  let program = $derived(parseProgram(draft));
  let sheet: HTMLDivElement;
  let preview = $state('');
  let file = $state('');
  let notices = $state('');
  let problem = $state('');
  let sending = $state(false);
  let serverError = $state('');
  let serverRequest: AbortController | undefined;

  // Effects run after Svelte updates the document. Cancel work on the previous
  // selection and release both object URLs on the next edit or on unmount.
  $effect(() => {
    const selection = program;
    const controller = new AbortController();
    const { signal } = controller;
    serverRequest?.abort();
    serverError = '';
    problem = '';
    file = '';
    if (!selection) {
      preview = '';
      return;
    }

    let image = '';
    let download = '';
    const timer = setTimeout(async () => {
      try {
        const { renderElement, getNoticesUrl } = await import('fullbleed/download');
        if (signal.aborted) return;
        notices = getNoticesUrl();
        const result = await renderElement(sheet, { css, previewDpi: 144, maxPages: 1, signal });
        if (signal.aborted) return;
        image = URL.createObjectURL(new Blob([result.previews[0]], { type: 'image/png' }));
        download = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
        preview = image;
        file = download;
      } catch (error) {
        if (signal.aborted) return;
        preview = '';
        problem = error instanceof Error && 'code' in error && error.code === 'MISSING_GLYPHS'
          ? 'The sample fonts cannot print every character. Try a different name.'
          : 'Could not make a PDF. Check your connection and try resetting the program.';
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
      serverRequest?.abort();
      if (image) URL.revokeObjectURL(image);
      if (download) URL.revokeObjectURL(download);
    };
  });

  async function fromServer() {
    if (!program || sending || !file) return;
    const request = new AbortController();
    serverRequest = request;
    sending = true;
    serverError = '';
    try {
      const response = await fetch(resolve('/program.pdf'), {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(program), signal: request.signal
      });
      if (!response.ok || response.headers.get('content-type') !== 'application/pdf') {
        throw new Error('Download failed');
      }
      const blob = await response.blob();
      if (request.signal.aborted) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'imprint-program.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      if (!request.signal.aborted) serverError = 'Server download failed. Try again shortly.';
    } finally {
      sending = false;
    }
  }
</script>

<svelte:head>
  <title>SvelteKit PDF example | Imprint Print Fair · Fullbleed</title>
  <meta name="description" content="Design a personal print fair program and download a PDF in your browser. Get the Svelte 5 project with a matching SvelteKit Node endpoint." />
</svelte:head>

<header>
  <a class="brand" href="https://fullbleed.dev">
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 48 48">
      <rect width="48" height="48" rx="10" fill="#2424bb"/>
      <path fill="#dbfa61" d="M7 34 23 6h9L16 34zm11 7L34 13h8L26 41z"/>
    </svg>
    Fullbleed
  </a>
  <span class="framework">SvelteKit</span>
  <nav aria-label="Developer resources">
    <a href="https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/svelte">View source</a>
    {#if hosted}
      <a download href="./fullbleed-sveltekit.zip" class="starter" rel="external">Get starter ZIP</a>
    {/if}
  </nav>
</header>

<main class={draft.color}>
  <section class="edit" aria-labelledby="title">
    <div class="topline">
      <span>IMPRINT 27 <i>/</i> PRINT FAIR</span>
      <button class="reset" onclick={() => draft = initial()}>Reset</button>
    </div>
    <h1 id="title">Make your program<span>.</span></h1>
    <p class="intro">Pick one workshop per time slot. Print a pocket guide for your day at the fair.</p>
    <div class="personal">
      <label for="name">Your name
        <input id="name" maxlength="28" autocomplete="off" spellcheck="false" bind:value={draft.name}
          aria-invalid={!program} placeholder="Add a name" aria-describedby="status" />
      </label>
      <fieldset class="inks">
        <legend>Ink</legend>
        {#each ['blue', 'red'] as ink}
          <label class={ink} title={ink === 'red' ? 'Vermilion' : 'Ultramarine'}>
            <input type="radio" name="ink" bind:group={draft.color} value={ink}
              aria-label={ink === 'red' ? 'Vermilion' : 'Ultramarine'} />
          </label>
        {/each}
      </fieldset>
    </div>

    <div class="choices">
      {#each slots as slot, i (slot.time)}
        <fieldset class="slot">
          <legend>{slot.time}</legend>
          <div class="pair">
            {#each slot.choices as choice, j (choice.title)}
              <label>
                <input type="radio" name={'slot-' + i} bind:group={draft.picks[i]} value={j} />
                <span>{choice.title}</span>
              </label>
            {/each}
          </div>
        </fieldset>
      {/each}
    </div>

    <div class="actions">
      {#if file}
        <a class="primary" href={file} download="imprint-program.pdf">
          Download PDF
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2v14M6 10l6 6 6-6M4 18v3h16v-3"/>
          </svg>
        </a>
      {:else}
        <button class="primary" disabled>Download PDF</button>
      {/if}
      {#if hosted}
        <a href="#proof" class="jump">See preview</a>
      {:else}
        <button class="secondary" disabled={!file || sending} onclick={fromServer}>
          {sending ? 'Sending…' : 'Download via server'}
        </button>
      {/if}
    </div>
    <p id="status" role="status" class={{ error: !program || problem || serverError }}>
      {#if !program}Enter a name of up to 28 characters.
      {:else if problem || serverError}{problem || serverError}
      {:else if !file}Rendering your PDF in this browser…
      {:else if hosted}Fullbleed builds your PDF in this browser. Your selections stay here.
      {:else}Only the server button sends your selections to this app.{/if}
    </p>
  </section>

  <section id="proof" aria-label="Print preview" aria-busy={!!program && !problem && !file}>
    <div class="mat">
      <div class={['paper', { pending: !file }]}>
        {#if preview}
          <img src={preview} alt="Program for {draft.name}. Text follows the footer." />
        {:else}
          <p>{!program || problem ? 'Preview unavailable' : 'Preparing your program…'}</p>
        {/if}
      </div>
    </div>
    <div class="caption"><span>PDF PREVIEW</span><span>A5 &nbsp; / &nbsp; 148 × 210 MM</span></div>
  </section>
</main>

<footer>
  <span>Made with <a href="https://www.npmjs.com/package/fullbleed">Fullbleed</a> and Svelte 5</span>
  {#if notices}<a href={notices} rel="external">License notices</a>{/if}
</footer>

<div class="document-text">
  <div bind:this={sheet}>
    {#if program}<ProgramSheet {program} />{/if}
  </div>
</div>
