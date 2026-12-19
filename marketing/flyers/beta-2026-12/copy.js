// Copy option B (the landing page's own headline): open flyer.html?copy=b or social.html?copy=b.
// Option A, in the HTML, is the recommended copy. See README.md.
if (new URLSearchParams(location.search).get('copy') === 'b') {
  document.body.classList.add('copy-b')
  const set = (key, html) =>
    document.querySelectorAll(`[data-copy="${key}"]`).forEach((el) => {
      el.innerHTML = html
    })
  set('headline', '<span>Earn your spot.</span><span>Keep getting <em>better.</em></span>')
  set('lede', 'Strength training for your sport, from your first lift to game day.')
}
