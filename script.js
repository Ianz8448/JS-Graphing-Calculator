const canvas = document.getElementById("graphCanvas");
const ctx = canvas.getContext("2d");

const expressionsContainer = document.getElementById("expressions");
const coordinates = document.getElementById("coordinates");

const COLORS = [
    "#2d70b3", "#c74440", "#388c46", "#6042a6",
    "#000000", "#ff9800", "#8e44ad", "#16a085"
];

let expressions = [];
let expressionID = 0;

let view = {
    xMin: -10,
    xMax: 10,
    yMin: -7,
    yMax: 7
};

let isDragging = false;
let lastMouse = { x: 0, y: 0 };

let settings = {
    grid: true,
    axes: true,
    labels: true
};

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
}

window.addEventListener("resize", resizeCanvas);

function getWidth() {
    return canvas.clientWidth;
}

function getHeight() {
    return canvas.clientHeight;
}

function mathToScreen(x, y) {
    return {
        x: (x - view.xMin) / (view.xMax - view.xMin) * getWidth(),
        y: getHeight() - (y - view.yMin) / (view.yMax - view.yMin) * getHeight()
    };
}

function screenToMath(px, py) {
    return {
        x: view.xMin + px / getWidth() * (view.xMax - view.xMin),
        y: view.yMax - py / getHeight() * (view.yMax - view.yMin)
    };
}

function niceStep(range) {
    const roughStep = range / 10;
    const power = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const normalized = roughStep / power;

    let step;

    if (normalized < 1.5) step = 1;
    else if (normalized < 3) step = 2;
    else if (normalized < 7) step = 5;
    else step = 10;

    return step * power;
}

function formatNumber(value) {
    if (Math.abs(value) < 1e-10) value = 0;

    if (Math.abs(value) >= 1000 ||
        (Math.abs(value) < 0.01 && value !== 0)) {
        return value.toExponential(2);
    }

    return Number(value.toFixed(4)).toString();
}

function drawGrid() {
    if (!settings.grid) return;

    const width = getWidth();
    const height = getHeight();

    const xStep = niceStep(view.xMax - view.xMin);
    const yStep = niceStep(view.yMax - view.yMin);

    ctx.lineWidth = 1;
    ctx.strokeStyle = "#eeeeee";

    let firstX = Math.ceil(view.xMin / xStep) * xStep;

    for (let x = firstX; x <= view.xMax; x += xStep) {
        const p = mathToScreen(x, 0);
        ctx.beginPath();
        ctx.moveTo(p.x, 0);
        ctx.lineTo(p.x, height);
        ctx.stroke();
    }

    let firstY = Math.ceil(view.yMin / yStep) * yStep;

    for (let y = firstY; y <= view.yMax; y += yStep) {
        const p = mathToScreen(0, y);
        ctx.beginPath();
        ctx.moveTo(0, p.y);
        ctx.lineTo(width, p.y);
        ctx.stroke();
    }

    if (!settings.labels) return;

    ctx.fillStyle = "#777";
    ctx.font = "12px Arial";

    for (let x = firstX; x <= view.xMax; x += xStep) {
        if (Math.abs(x) < xStep / 10) continue;

        const p = mathToScreen(x, 0);
        if (p.x < 20 || p.x > width - 20) continue;

        const axisY = mathToScreen(0, 0).y;
        ctx.fillText(
            formatNumber(x),
            p.x + 4,
            axisY > height - 20 ? height - 5 : axisY + 15
        );
    }

    for (let y = firstY; y <= view.yMax; y += yStep) {
        if (Math.abs(y) < yStep / 10) continue;

        const p = mathToScreen(0, y);
        if (p.y < 15 || p.y > height - 10) continue;

        ctx.fillText(formatNumber(y), 6, p.y - 4);
    }
}

function drawAxes() {
    if (!settings.axes) return;

    const width = getWidth();
    const height = getHeight();

    ctx.strokeStyle = "#555";
    ctx.fillStyle = "#555";
    ctx.lineWidth = 1.5;

    if (view.yMin <= 0 && view.yMax >= 0) {
        const p = mathToScreen(0, 0);

        ctx.beginPath();
        ctx.moveTo(0, p.y);
        ctx.lineTo(width, p.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(width - 8, p.y - 4);
        ctx.lineTo(width, p.y);
        ctx.lineTo(width - 8, p.y + 4);
        ctx.stroke();
    }

    if (view.xMin <= 0 && view.xMax >= 0) {
        const p = mathToScreen(0, 0);

        ctx.beginPath();
        ctx.moveTo(p.x, 0);
        ctx.lineTo(p.x, height);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(p.x - 4, 8);
        ctx.lineTo(p.x, 0);
        ctx.lineTo(p.x + 4, 8);
        ctx.stroke();
    }
}

function preprocessExpression(expression) {
    let expr = expression.toLowerCase().replace(/\s+/g, "");

    expr = expr.replace(/\bpi\b/g, "Math.PI");
    expr = expr.replace(/\be\b/g, "Math.E");

    const functions = [
        "sin", "cos", "tan", "asin", "acos", "atan",
        "sqrt", "abs", "floor", "ceil", "exp", "log", "ln"
    ];

    for (const fn of functions) {
        if (fn === "ln") {
            expr = expr.replace(/\bln(?=\()/g, "Math.log");
        } else if (fn === "log") {
            expr = expr.replace(/\blog(?=\()/g, "Math.log10");
        } else {
            expr = expr.replace(
                new RegExp(`\\b${fn}(?=\\()`, "g"),
                `Math.${fn}`
            );
        }
    }

    expr = expr.replace(/\^/g, "**");

    expr = expr.replace(/(\d|\))(?=x|\()/g, "$1*");
    expr = expr.replace(/(x)(?=\d)/g, "$1*");
    expr = expr.replace(/(Math\.PI|Math\.E)(?=x|\()/g, "$1*");

    return expr;
}

function createFunction(expression) {
    try {
        let expr = preprocessExpression(expression);

        if (expr.includes("=")) {
            const parts = expr.split("=");

            if (parts.length !== 2 || parts[0].trim() !== "y") {
                return null;
            }

            expr = parts[1];
        }

        const allowed = /^[0-9x+\-*/().,\s_a-zA-Z*]*$/;

        if (!allowed.test(expr)) return null;

        const fn = new Function("x", `"use strict"; return (${expr});`);
        const test = fn(0);

        if (typeof test !== "number" && typeof test !== "undefined") {
            return null;
        }

        return fn;
    } catch {
        return null;
    }
}

function drawFunction(expression, color) {
    const fn = createFunction(expression);
    if (!fn) return;

    const width = getWidth();
    const pixelsPerUnit = width / (view.xMax - view.xMin);
    const step = 1 / pixelsPerUnit;

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();

    let drawing = false;
    let previousY = null;

    for (let x = view.xMin; x <= view.xMax; x += step) {
        let y;

        try {
            y = fn(x);
        } catch {
            drawing = false;
            previousY = null;
            continue;
        }

        if (typeof y !== "number" || !Number.isFinite(y)) {
            drawing = false;
            previousY = null;
            continue;
        }

        const screen = mathToScreen(x, y);

        if (screen.y < -1000 || screen.y > getHeight() + 1000) {
            drawing = false;
            previousY = screen.y;
            continue;
        }

        if (previousY !== null &&
            Math.abs(screen.y - previousY) > getHeight() * 0.5) {
            drawing = false;
        }

        if (!drawing) {
            ctx.moveTo(screen.x, screen.y);
            drawing = true;
        } else {
            ctx.lineTo(screen.x, screen.y);
        }

        previousY = screen.y;
    }

    ctx.stroke();
}

function draw() {
    const width = getWidth();
    const height = getHeight();

    ctx.clearRect(0, 0, width, height);

    drawGrid();
    drawAxes();

    expressions.forEach(expression => {
        if (expression.value.trim()) {
            drawFunction(expression.value, expression.color);
        }
    });
}

function addExpression(value = "") {
    const id = expressionID++;
    const color = COLORS[id % COLORS.length];

    const expression = { id, value, color };
    expressions.push(expression);

    const element = document.createElement("div");
    element.className = "expression";
    element.dataset.id = id;

    element.innerHTML = `
        <div class="expression-color" style="background:${color}"></div>
        <input class="expression-input"
               type="text"
               placeholder="y ="
               spellcheck="false"
               autocomplete="off">
        <button class="delete-expression" title="Delete expression">×</button>
    `;

    const input = element.querySelector(".expression-input");
    const deleteButton = element.querySelector(".delete-expression");

    input.value = value;

    input.addEventListener("input", () => {
        expression.value = input.value;
        draw();
    });

    deleteButton.addEventListener("click", () => {
        expressions = expressions.filter(item => item.id !== id);
        element.remove();
        draw();
    });

    expressionsContainer.appendChild(element);
    input.focus();
    draw();
}

document.getElementById("addExpression")
    .addEventListener("click", () => addExpression());

document.getElementById("addExpressionBottom")
    .addEventListener("click", () => addExpression());

canvas.addEventListener("mousedown", event => {
    isDragging = true;
    lastMouse.x = event.clientX;
    lastMouse.y = event.clientY;
    canvas.style.cursor = "grabbing";
});

window.addEventListener("mouseup", () => {
    isDragging = false;
    canvas.style.cursor = "crosshair";
});

canvas.addEventListener("mousemove", event => {
    const rect = canvas.getBoundingClientRect();

    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;

    const point = screenToMath(mouseX, mouseY);

    coordinates.innerHTML =
        `x: ${formatNumber(point.x)} &nbsp;&nbsp; y: ${formatNumber(point.y)}`;

    if (!isDragging) return;

    const dx = event.clientX - lastMouse.x;
    const dy = event.clientY - lastMouse.y;

    const xUnits = dx / getWidth() * (view.xMax - view.xMin);
    const yUnits = dy / getHeight() * (view.yMax - view.yMin);

    view.xMin -= xUnits;
    view.xMax -= xUnits;
    view.yMin += yUnits;
    view.yMax += yUnits;

    lastMouse.x = event.clientX;
    lastMouse.y = event.clientY;

    draw();
});

canvas.addEventListener("wheel", event => {
    event.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    const mouse = screenToMath(mouseX, mouseY);

    const zoomFactor = event.deltaY < 0 ? 0.85 : 1.18;

    view.xMin = mouse.x + (view.xMin - mouse.x) * zoomFactor;
    view.xMax = mouse.x + (view.xMax - mouse.x) * zoomFactor;
    view.yMin = mouse.y + (view.yMin - mouse.y) * zoomFactor;
    view.yMax = mouse.y + (view.yMax - mouse.y) * zoomFactor;

    draw();
}, { passive: false });

function zoom(centerX, centerY, factor) {
    view.xMin = centerX + (view.xMin - centerX) * factor;
    view.xMax = centerX + (view.xMax - centerX) * factor;
    view.yMin = centerY + (view.yMin - centerY) * factor;
    view.yMax = centerY + (view.yMax - centerY) * factor;
    draw();
}

document.getElementById("zoomIn")
    .addEventListener("click", () => zoom(0, 0, 0.75));

document.getElementById("zoomOut")
    .addEventListener("click", () => zoom(0, 0, 1.33));

function resetView() {
    view = {
        xMin: -10,
        xMax: 10,
        yMin: -7,
        yMax: 7
    };

    draw();
}

document.getElementById("resetView")
    .addEventListener("click", resetView);

document.getElementById("resetViewGraph")
    .addEventListener("click", resetView);

const settingsPanel = document.getElementById("settingsPanel");

document.getElementById("settingsButton")
    .addEventListener("click", () => {
        settingsPanel.classList.toggle("hidden");
    });

document.getElementById("gridToggle")
    .addEventListener("change", event => {
        settings.grid = event.target.checked;
        draw();
    });

document.getElementById("axesToggle")
    .addEventListener("change", event => {
        settings.axes = event.target.checked;
        draw();
    });

document.getElementById("labelsToggle")
    .addEventListener("change", event => {
        settings.labels = event.target.checked;
        draw();
    });

document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key === "=") {
        event.preventDefault();
        zoom(0, 0, 0.75);
    }

    if ((event.ctrlKey || event.metaKey) && event.key === "-") {
        event.preventDefault();
        zoom(0, 0, 1.33);
    }

    if (event.key === "Escape") {
        settingsPanel.classList.add("hidden");
    }
});

let lastTouch = null;

canvas.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) return;

    const touch = event.touches[0];
    lastTouch = { x: touch.clientX, y: touch.clientY };
});

canvas.addEventListener("touchmove", event => {
    if (event.touches.length !== 1 || !lastTouch) return;

    event.preventDefault();

    const touch = event.touches[0];

    const dx = touch.clientX - lastTouch.x;
    const dy = touch.clientY - lastTouch.y;

    const xUnits = dx / getWidth() * (view.xMax - view.xMin);
    const yUnits = dy / getHeight() * (view.yMax - view.yMin);

    view.xMin -= xUnits;
    view.xMax -= xUnits;
    view.yMin += yUnits;
    view.yMax += yUnits;

    lastTouch = { x: touch.clientX, y: touch.clientY };

    draw();
}, { passive: false });

canvas.addEventListener("touchend", () => {
    lastTouch = null;
});

resizeCanvas();

addExpression("x^2");
addExpression("sin(x)");
