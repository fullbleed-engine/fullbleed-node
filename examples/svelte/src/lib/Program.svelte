<script lang="ts">
  import { slots, type Program } from './program';
  import { poster } from './art';

  let { program }: { program: Program } = $props();
  const sessions = $derived(slots.map((slot, i) => ({ time: slot.time, ...slot.choices[program.picks[i]] })));
</script>

<article class="program {program.color}">
  <table class="edition">
    <tbody><tr>
      <td>PRINT FAIR</td>
      <td>PIER 04</td>
      <td class="right">SAT 20 MAR 2027</td>
    </tr></tbody>
  </table>
  <table class="masthead">
    <tbody><tr>
      <td><h1>IMPRINT</h1></td>
      <td class="right year">27</td>
    </tr></tbody>
  </table>
  <img class="poster" src={poster(program.color)} alt="" />
  <p class="kicker">DAY PROGRAM FOR</p>
  <h2>{program.name}</h2>
  <table class="sessions">
    <tbody>
      {#each sessions as session (session.time)}
        <tr>
          <th scope="row">{session.time}</th>
          <td>{session.title}<p>{session.host}</p></td>
          <td class="right room">{session.room}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  <p class="footer">Doors open at 09:30. Collect your print kit at the welcome desk.</p>
</article>
