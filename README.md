<img src="https://www.nolangraysongames.com/Title.png" alt="Title"/>
<h2>The official Code For Nolan And Grayson Games Portal</h2>
<p>Nolan's And Grayson's Games is a wesite where user can get links to play games at school and bypassing the Securely Fire Wall. Our goal is to have a >50% HTML website where any one can add it to a website hosting platform and play games. We are also aiming to have may games that are in the website that launch in about:Blank. But If your a kid going to a school we recommend that you only play games if you habve nothing to do.</p>
<p>If you are trying to find games for school we recommend you use our Portal <a href="https://www.nolangraysongames.com">nolangraysongames.com</a> if that is blocked we also recommend that you join our <a href="https://discord.gg/nNCWgRJZ7v">Discord</a> Linked here for useable uptodate links. But what ever you do thanks for using Nolan's and Grayson's Games</p>
<img class="small" src="https://www.nolangraysongames.com/Logo.png" alt="Logo"/>

<h2>Playing offline (v1.9.0)</h2>
<p>There are two ways to play without internet:</p>
<ul>
<li><b>Save offline on the website.</b> Open a game and press <b>Save offline</b> (or right-click a tile). The site itself keeps working with no connection after your first visit, and saved games play from your browser. Games that stream from other servers say “Play once”: play them for a minute while online so every file gets saved.</li>
<li><b>The offline file.</b> Go to <b>Offline</b> in the sidebar, pick games, and press <b>Download offline file</b>. You get one <code>Nolan's and Grayson's Games Offline.html</code> with the whole site and those games inside. Double-click it anywhere, even on a USB drive. Only games that are a single file (our own originals, the big Eaglercraft builds, and games you import) can go inside it.</li>
</ul>

<h2>Files</h2>
<ul>
<li><code>index.html</code> is the whole site in one file (styles, script, font and logo are all inside it). Edit it directly, no build step.</li>
<li><code>sw.js</code> is the service worker that makes offline mode work. When jsDelivr is blocked or fails, it loads game files from jsDelivr's other hostnames, from GitHub (<code>raw.githubusercontent.com</code>), or from <code>lib/ruffle/</code>. When githack is blocked or fails, it uses GitHub or jsDelivr. Games made for YouTube Playables get <code>lib/ytgame.js</code> in place of YouTube's own script, which never answers outside YouTube.</li>
<li><code>lib/</code> holds three.js and matter.js so our own originals don't need a CDN, <code>lib/standalone.js</code> goes inside downloaded games (the Download HTML file button) and finds their files when jsDelivr is blocked, like <code>sw.js</code> does on the site, and <code>lib/ruffle/</code> holds Ruffle 0.8.0 for Flash games when jsDelivr can't be reached. <code>fonts/</code> holds the Archivo font for the 404 and Legal pages. <code>icons/</code> and <code>manifest.webmanifest</code> let people install the site as an app.</li>
<li><code>lib/tabs.js</code> is the list of names and icons for the tab disguise (Settings, Privacy). <code>404.html</code> is the page for broken links; its styles are copied from <code>index.html</code>.</li>
<li><code>games/licenses/</code> credits the open-source games (Hextris, A Dark Room, Particle Clicker and the rest) and holds each one's license. Those games, and our own originals, are single files, so they work in the offline file too. <code>covers/</code> has their cover art, and <code>covers/eagler/</code> has the icon of each Eaglercraft version.</li>
<li><code>games/ugs/</code> holds the games from the Ultimate Game Stash Drive folder. Each is a small loader page that streams its game files from a CDN (mostly jsDelivr), so they need the internet. Their entries are in <code>BASE_GAMES</code> in <code>index.html</code>, which the site sorts A to Z, so order in the file doesn't matter. <code>covers/ugs/</code> has their cover art (320px webp): from gn-math's covers, libretro's box art for console games, or a screenshot of the game. Every one also has an <code>icon</code> emoji, which fills the tile when there's no picture.</li>
<li><code>firebase/</code> has the rules and setup steps for the free Firebase database behind everyone's ratings, bug reports, plays and the visit counter. The site uses the Firebase project <code>nolangraysongames-f850a</code>; its config is the <code>FIREBASE</code> line in <code>index.html</code>, and emptying it turns those features off. See <code>firebase/README.md</code>.</li>
<li>Bump <code>SHELL_CACHE</code> in <code>sw.js</code> when you change <code>index.html</code> a lot, so everyone gets the new version on their next visit.</li>
</ul>
