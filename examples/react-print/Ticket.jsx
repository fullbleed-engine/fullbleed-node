// SPDX-License-Identifier: MIT
export const sessions = ['Fri 12 Mar', 'Sat 13 Mar', 'Sun 14 Mar'];
export const sample = { guest: 'Ellis Parker', session: sessions[1], seat: 'B07' };

// Ordinary React markup. Both the interactive app and Node import this file.
export function Ticket({ guest, session, seat }) {
  return <article className="ticket">
    <div className="printmark" aria-hidden="true">
      {[0, 1, 2, 3, 4].map(i => <div key={i} className="ring"
        style={{ left: 14 + i * 16, top: 20 + i * 16, width: 286 - 32 * i, height: 286 - 32 * i }} />)}
    </div>
    <div className="label imprint">FOLIO PRESS &nbsp; / &nbsp; STUDIO 03</div>
    <h2>Ink after<br />dark</h2>
    <div className="description">Letterpress workshop</div>
    <div className="slot">{session} 2027 &nbsp; · &nbsp; 7 PM</div>
    <div className="label holder">ISSUED TO</div>
    <div className="guest" style={{ fontSize: guest.length > 16 ? 12 : guest.length > 12 ? 14 : 18 }}>{guest}</div>
    <div className="stub">
      <div className="label">ADMIT ONE</div>
      <div className="sun" aria-hidden="true" />
      <div className="label seatLabel">SEAT</div>
      <div className="seat">{seat}</div>
    </div>
  </article>;
}
