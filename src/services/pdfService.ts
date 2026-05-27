import type { Budget, BudgetPdfOptions, SendBudgetPdfParams } from "../types";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("pt-BR").format(value);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function generateBudgetHtml(budget: Budget): string {
  const companyName = process.env.COMPANY_NAME || "Minha Empresa";
  const companyPhone = process.env.COMPANY_PHONE || "";
  const createdAt = new Intl.DateTimeFormat("pt-BR").format(budget.createdAt);
  const clientRows = [
    `<strong>Cliente:</strong> ${escapeHtml(budget.client.name)}`,
    budget.client.address
      ? `<strong>Endereco:</strong> ${escapeHtml(budget.client.address)}`
      : "",
    budget.client.phone
      ? `<strong>Telefone:</strong> ${escapeHtml(budget.client.phone)}`
      : "",
    budget.client.email
      ? `<strong>Email:</strong> ${escapeHtml(budget.client.email)}`
      : "",
  ]
    .filter((row) => row.length > 0)
    .map((row) => `<div>${row}</div>`)
    .join("");

  const rows = budget.items
    .map((item) => {
      return `
        <tr>
          <td>${escapeHtml(item.description)}</td>
          <td class="number">${formatNumber(item.quantity)}</td>
          <td class="number">${formatCurrency(item.unitPrice)}</td>
          <td class="number">${formatCurrency(item.total)}</td>
        </tr>
      `;
    })
    .join("");

  const discountRows = budget.totals.discountPercent
    ? `
      <div class="total-line">
        <span>Desconto a vista (${formatNumber(budget.totals.discountPercent)}%)</span>
        <strong>${formatCurrency(budget.totals.discount)}</strong>
      </div>
      <div class="total-line grand-total">
        <span>Total a vista</span>
        <strong>${formatCurrency(budget.totals.total)}</strong>
      </div>
    `
    : `
      <div class="total-line grand-total">
        <span>Total geral</span>
        <strong>${formatCurrency(budget.totals.total)}</strong>
      </div>
    `;

  return `
    <!doctype html>
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>Orcamento</title>
        <style>
          * {
            box-sizing: border-box;
          }

          body {
            margin: 0;
            color: #1f2937;
            font-family: Arial, sans-serif;
            font-size: 14px;
          }

          .page {
            padding: 40px;
          }

          .header {
            align-items: flex-start;
            border-bottom: 2px solid #111827;
            display: flex;
            justify-content: space-between;
            padding-bottom: 20px;
          }

          .company {
            font-size: 24px;
            font-weight: 700;
          }

          .muted {
            color: #6b7280;
          }

          .client-box {
            border: 1px solid #d1d5db;
            margin-top: 16px;
            padding: 12px;
          }

          h1 {
            font-size: 22px;
            margin: 32px 0 12px;
          }

          table {
            border-collapse: collapse;
            margin-top: 20px;
            width: 100%;
          }

          th {
            background: #111827;
            color: #ffffff;
            font-size: 12px;
            text-align: left;
            text-transform: uppercase;
          }

          th,
          td {
            border: 1px solid #d1d5db;
            padding: 10px;
          }

          .number {
            text-align: right;
          }

          .totals {
            margin-left: auto;
            margin-top: 24px;
            width: 320px;
          }

          .total-line {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
          }

          .grand-total {
            border-top: 2px solid #111827;
            font-size: 18px;
            margin-top: 8px;
            padding-top: 12px;
          }

          .footer {
            border-top: 1px solid #d1d5db;
            color: #6b7280;
            margin-top: 48px;
            padding-top: 16px;
          }
        </style>
      </head>
      <body>
        <main class="page">
          <section class="header">
            <div>
              <div class="company">${escapeHtml(companyName)}</div>
              ${companyPhone ? `<div class="muted">${escapeHtml(companyPhone)}</div>` : ""}
            </div>
            <div class="muted">Data: ${createdAt}</div>
          </section>

          <h1>Orcamento</h1>
          <section class="client-box">
            ${clientRows}
          </section>

          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th class="number">Qtd</th>
                <th class="number">Valor unitario</th>
                <th class="number">Subtotal</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>

          <section class="totals">
            <div class="total-line">
              <span>Total</span>
              <strong>${formatCurrency(budget.totals.subtotal)}</strong>
            </div>
            ${discountRows}
          </section>

          <section class="footer">
            Validade do orcamento 7 dias.
          </section>
        </main>
      </body>
    </html>
  `;
}

export async function generateBudgetPdf(
  budget: Budget,
  options?: BudgetPdfOptions,
): Promise<Buffer> {
  const { default: puppeteer } = await import("puppeteer");
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(generateBudgetHtml(budget), {
      waitUntil: "load",
    });

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: {
        top: "0",
        right: "0",
        bottom: "0",
        left: "0",
      },
    });

    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

export async function sendBudgetPdf(
  params: SendBudgetPdfParams,
): Promise<void> {
  const fileName = "orcamento.pdf";
  const pdf = await generateBudgetPdf(params.budget, { fileName });

  await params.bot.telegram.sendDocument(params.chatId, {
    source: pdf,
    filename: fileName,
  });
}
