const $ = (s) => document.querySelector(s);

// Se algo quebrar ao iniciar, avisa na tela em vez de ficar em "Carregando..." para sempre
window.addEventListener("error", () => {
  const s = $("#status");
  if (s && s.textContent === "Carregando...") {
    s.textContent =
      "Não foi possível iniciar a página. Confira se index.html, style.css e script.js são da mesma versão.";
  }
});

// Código do clima (Open-Meteo) -> tema do fundo, texto e ícone
function clima(code, isDay) {
  if (code === 0) return isDay ? ["clear-day", "Céu limpo", "☀️"] : ["clear-night", "Céu limpo", "🌙"];
  if (code <= 2) return isDay ? ["clear-day", "Parcialmente nublado", "⛅"] : ["clear-night", "Poucas nuvens", "☁️"];
  if (code === 3) return ["cloudy", "Nublado", "☁️"];
  if (code === 45 || code === 48) return ["fog", "Neblina", "🌁"];
  if (code >= 51 && code <= 57) return ["rain", "Garoa", "🌦️"];
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ["rain", "Chuva", "🌧️"];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["snow", "Neve", "❄️"];
  if (code >= 95) return ["storm", "Tempestade", "⛈️"];
  return ["cloudy", "Nublado", "☁️"];
}

// ---------- Fundo e efeitos ----------
function aplicarTema(tema) {
  document.querySelectorAll(".sky").forEach((el) => el.classList.toggle("on", el.dataset.t === tema));

  const fx = $("#fx");
  fx.innerHTML = "";
  fx.className = "fx" + (tema === "storm" ? " storm" : "");

  const chuva = tema === "rain" || tema === "storm";
  const neve = tema === "snow";
  if (!chuva && !neve) return;

  const total = chuva ? 80 : 55;
  for (let i = 0; i < total; i++) {
    const el = document.createElement("span");
    el.className = chuva ? "drop" : "flake";
    el.style.left = Math.random() * 100 + "%";
    el.style.animationDuration = (chuva ? 0.7 + Math.random() * 0.6 : 5 + Math.random() * 6) + "s";
    el.style.animationDelay = -Math.random() * 8 + "s";
    if (neve) el.style.opacity = 0.4 + Math.random() * 0.6;
    fx.appendChild(el);
  }
}

// ---------- Busca de lugares ----------
async function buscarLugares(nome) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(nome)}&count=5&language=pt&format=json`;
  const resp = await fetch(url);
  const dados = await resp.json();
  return dados.results || [];
}

// Estado e país, sem repetir o nome da cidade (ex.: "Nova Iorque, Nova Iorque")
function regiao(l) {
  return [...new Set([l.admin1, l.country].filter(Boolean))].filter((p) => p !== l.name).join(", ");
}

function nomeCompleto(l) {
  return [l.name, regiao(l)].filter(Boolean).join(", ");
}

// ---------- Previsão ----------
async function carregar(lugar) {
  const status = $("#status");
  status.textContent = "Carregando...";
  $("#card").hidden = true;

  try {
    const url =
      "https://api.open-meteo.com/v1/forecast" +
      `?latitude=${lugar.latitude}&longitude=${lugar.longitude}` +
      "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max" +
      "&hourly=relative_humidity_2m,temperature_2m,precipitation_probability,wind_speed_10m" +
      "&timezone=auto&forecast_days=5";
    const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!resp.ok) throw new Error("Falha na resposta");
    mostrar(lugar, await resp.json());
    status.textContent = "";
  } catch (erro) {
    status.textContent = "Não foi possível carregar a previsão. Verifique sua conexão e tente de novo.";
  }
}

// ---------- Gráfico por hora ----------
const SERIES = {
  temp: { cor: "#ffc83d", fmt: (v) => Math.round(v) + "°", nome: "Temperatura" },
  chuva: { cor: "#7cc4ff", fmt: (v) => Math.round(v) + "%", nome: "Chance de chuva" },
  vento: { cor: "#7ee8b0", fmt: (v) => Math.round(v) + " km/h", nome: "Vento" },
};

let horario = null; // dados por hora de todos os dias
let horaAgora = 0;
let aba = "temp";
let diaAtual = 0;

function desenharGrafico() {
  const svg = $("#svg");
  if (!horario) return;

  const s = SERIES[aba];
  const inicio = diaAtual * 24;
  const valores = horario[aba].slice(inicio, inicio + 24).map((v) => v ?? 0);
  if (valores.length < 24) {
    svg.innerHTML = "";
    return;
  }

  $(".grafico").style.setProperty("--cor", s.cor);

  // Área do desenho: margens laterais de 24, rótulos em cima e horas embaixo
  const base = 150;
  const topo = 44;
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  let lo = 0;
  let hi = 100;
  if (aba === "temp") {
    lo = min - Math.max(3, (max - min) * 0.8);
    hi = max + 1;
  } else if (aba === "vento") {
    hi = Math.max(10, max * 1.15);
  }

  const x = (i) => 24 + i * (672 / 23);
  const y = (v) => base - ((v - lo) / (hi - lo)) * (base - topo);

  // Curva suave passando por todas as horas
  let linha = `M ${x(0)} ${y(valores[0])}`;
  for (let i = 1; i < 24; i++) {
    const mx = (x(i - 1) + x(i)) / 2;
    linha += ` C ${mx} ${y(valores[i - 1])} ${mx} ${y(valores[i])} ${x(i)} ${y(valores[i])}`;
  }
  const area = `${linha} L ${x(23)} ${base} L ${x(0)} ${base} Z`;

  let marcas = "";
  for (let h = 1; h < 24; h += 3) {
    const hora = String(h).padStart(2, "0") + ":00";
    marcas += `<text x="${x(h)}" y="${y(valores[h]) - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" fill-opacity="0.85">${s.fmt(valores[h]).replace(" km/h", "")}</text>`;
    marcas += `<text x="${x(h)}" y="178" text-anchor="middle" font-size="12" fill="#fff" fill-opacity="0.75">${hora}</text>`;
  }

  // Pontos invisíveis para mostrar o valor ao passar o mouse
  let dicas = "";
  for (let i = 0; i < 24; i++) {
    const hora = String(i).padStart(2, "0") + ":00";
    dicas += `<circle cx="${x(i)}" cy="${y(valores[i])}" r="7" fill="transparent"><title>${hora} - ${s.nome}: ${s.fmt(valores[i])}</title></circle>`;
  }

  // Marca a hora atual quando o dia escolhido é hoje
  const agora =
    diaAtual === 0
      ? `<circle cx="${x(horaAgora)}" cy="${y(valores[horaAgora])}" r="4.5" fill="#fff" stroke="${s.cor}" stroke-width="2" />`
      : "";

  svg.innerHTML =
    `<path d="${area}" fill="${s.cor}" fill-opacity="0.22" />` +
    `<path d="${linha}" fill="none" stroke="${s.cor}" stroke-width="2.5" stroke-linecap="round" />` +
    agora +
    marcas +
    dicas;
}

const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const graus = (n) => Math.round(n) + "°";

function mostrar(lugar, d) {
  const c = d.current;
  const umidade = d.hourly.relative_humidity_2m;

  horario = {
    temp: d.hourly.temperature_2m,
    chuva: d.hourly.precipitation_probability,
    vento: d.hourly.wind_speed_10m,
  };
  horaAgora = Number(c.time.slice(11, 13));

  // Monta os dados de cada dia: o primeiro usa o clima de agora, os outros usam o resumo do dia
  const dias = d.daily.time.map((dia, i) => {
    const mm = graus(d.daily.temperature_2m_min[i]) + " / " + graus(d.daily.temperature_2m_max[i]);

    if (i === 0) {
      const [tema, texto, icone] = clima(c.weather_code, c.is_day === 1);
      return {
        nome: "Hoje",
        tema,
        cond: icone + " " + texto,
        icone: clima(d.daily.weather_code[0], true)[2],
        rot: "Agora",
        temp: graus(c.temperature_2m),
        sens: "Sensação de " + graus(c.apparent_temperature),
        hora: "Hora local: " + c.time.slice(11, 16),
        lUmid: "Umidade",
        umid: c.relative_humidity_2m + "%",
        lVento: "Vento",
        vento: Math.round(c.wind_speed_10m) + " km/h",
        mm,
      };
    }

    const [tema, texto, icone] = clima(d.daily.weather_code[i], true);
    const horas = umidade.slice(i * 24, i * 24 + 24);
    const media = horas.length ? horas.reduce((a, b) => a + b, 0) / horas.length : null;
    const data = new Date(dia + "T12:00:00");

    return {
      nome: data.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
      tema,
      cond: icone + " " + texto,
      icone,
      rot: "Máxima",
      temp: graus(d.daily.temperature_2m_max[i]),
      sens: "Mínima de " + graus(d.daily.temperature_2m_min[i]),
      hora: maiuscula(data.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })),
      lUmid: "Umidade média",
      umid: media === null ? "–" : Math.round(media) + "%",
      lVento: "Vento máximo",
      vento: Math.round(d.daily.wind_speed_10m_max[i]) + " km/h",
      mm,
    };
  });

  $("#cidade").textContent = nomeCompleto(lugar);

  // Preenche o cartão com os dados do dia escolhido e troca o fundo
  function exibir(i) {
    const x = dias[i];
    $("#hora").textContent = x.hora;
    $("#rot").textContent = x.rot;
    $("#temp").textContent = x.temp;
    $("#cond").textContent = x.cond;
    $("#sens").textContent = x.sens;
    $("#lUmid").textContent = x.lUmid;
    $("#umid").textContent = x.umid;
    $("#lVento").textContent = x.lVento;
    $("#vento").textContent = x.vento;
    $("#minmax").textContent = x.mm;
    document.querySelectorAll("#dias button").forEach((b) => b.setAttribute("aria-pressed", Number(b.dataset.i) === i));
    aplicarTema(x.tema);
    diaAtual = i;
    desenharGrafico();
  }

  $("#dias").innerHTML = dias
    .map(
      (x, i) => `<li>
        <button type="button" data-i="${i}" aria-pressed="${i === 0}">
          <small>${x.nome}</small>
          <span class="ic">${x.icone}</span>
          <strong>${Math.round(d.daily.temperature_2m_max[i])}°</strong>
          <small>${Math.round(d.daily.temperature_2m_min[i])}°</small>
        </button>
      </li>`,
    )
    .join("");

  document.querySelectorAll("#dias button").forEach((btn) => {
    btn.addEventListener("click", () => exibir(Number(btn.dataset.i)));
  });

  $("#card").hidden = false;
  exibir(0);
}

// ---------- Sugestões enquanto digita ----------
const lista = $("#sugestoes");
let espera;

function fecharSugestoes() {
  lista.hidden = true;
  lista.innerHTML = "";
}

function escolher(lugar) {
  $("#q").value = "";
  fecharSugestoes();
  carregar(lugar);
}

$("#q").addEventListener("input", (e) => {
  clearTimeout(espera);
  const texto = e.target.value.trim();
  if (texto.length < 2) return fecharSugestoes();

  espera = setTimeout(async () => {
    try {
      const lugares = await buscarLugares(texto);
      lista.innerHTML = "";
      lugares.forEach((l) => {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.innerHTML = `${l.name} <small>${regiao(l)}</small>`;
        b.addEventListener("click", () => escolher(l));
        li.appendChild(b);
        lista.appendChild(li);
      });
      lista.hidden = lugares.length === 0;
    } catch (erro) {
      fecharSugestoes();
    }
  }, 300);
});

$("#form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const texto = $("#q").value.trim();
  if (!texto) return;
  const lugares = await buscarLugares(texto).catch(() => []);
  if (lugares.length) escolher(lugares[0]);
  else {
    fecharSugestoes();
    $("#status").textContent = `Nenhum lugar encontrado para "${texto}".`;
    $("#card").hidden = true;
  }
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search")) fecharSugestoes();
});

// ---------- Minha localização ----------
$("#geo").addEventListener("click", () => {
  if (!navigator.geolocation) {
    $("#status").textContent = "Seu navegador não permite usar a localização.";
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (p) => carregar({ name: "Sua localização", latitude: p.coords.latitude, longitude: p.coords.longitude }),
    () => {
      $("#status").textContent = "Não foi possível acessar sua localização. Libere a permissão e tente de novo.";
    },
  );
});

// ---------- Abas do gráfico ----------
$("#abas")?.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  aba = b.dataset.a;
  document.querySelectorAll("#abas button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  desenharGrafico();
});

// ---------- Início ----------
carregar({ name: "Tokyo", country: "Japão", latitude: 35.6895, longitude: 139.6917 });
