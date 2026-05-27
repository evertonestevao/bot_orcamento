import "dotenv/config";
import { Markup, Telegraf } from "telegraf";
import { sendBudgetPdf } from "./services/pdfService";
import type { Budget, ClientData } from "./types";

const botToken = process.env.BOT_TOKEN;

if (!botToken || botToken === "COLE_AQUI_O_TOKEN_DO_BOT") {
  throw new Error(
    "BOT_TOKEN nao encontrado. Configure a variavel no arquivo .env.",
  );
}

const bot = new Telegraf(botToken);
const latestBudgets = new Map<number | string, Budget>();
const waitingForClientData = new Set<number | string>();

interface MessageItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface BudgetMessageData {
  items: MessageItem[];
  discountPercent?: number;
}

function parseNumber(value: string): number {
  return Number(value.trim().replace(/\./g, "").replace(",", "."));
}

function parseDiscountPercent(line: string): number | undefined {
  const match = line.match(/desconto\s+(\d+(?:[,.]\d+)?)\s*%/i);

  if (!match) {
    return undefined;
  }

  const discountPercent = parseNumber(match[1]);

  return Number.isNaN(discountPercent) ? undefined : discountPercent;
}

function parseBudgetMessage(message: string): BudgetMessageData {
  const discountPercent = message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/^-+\s*/, ""))
    .map(parseDiscountPercent)
    .find((discount) => discount !== undefined);

  const items = message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/^-+\s*/, ""))
    .filter((line) => parseDiscountPercent(line) === undefined)
    .map((line) => {
      const [description, quantityText, unitPriceText] = line
        .split("|")
        .map((part) => part.trim());

      if (!description || !quantityText || !unitPriceText) {
        return null;
      }

      const quantity = parseNumber(quantityText);
      const unitPrice = parseNumber(unitPriceText);

      if (Number.isNaN(quantity) || Number.isNaN(unitPrice)) {
        return null;
      }

      return {
        description,
        quantity,
        unitPrice,
        total: quantity * unitPrice,
      };
    })
    .filter((item): item is MessageItem => item !== null);

  return { items, discountPercent };
}

function parseClientData(message: string): ClientData {
  const client: ClientData = {
    name: "Cliente",
  };

  message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .forEach((line) => {
      const separatorIndex = line.indexOf(":");

      if (separatorIndex === -1) {
        return;
      }

      const rawLabel = line.slice(0, separatorIndex).trim();
      const value = line.slice(separatorIndex + 1).trim();
      const label = rawLabel
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

      if (!value) {
        return;
      }

      if (label === "nome cliente" || label === "nome" || label === "cliente") {
        client.name = value;
        return;
      }

      if (label === "endereco") {
        client.address = value;
        return;
      }

      if (label === "telefone" || label === "celular") {
        client.phone = value;
        return;
      }

      if (label === "email" || label === "e-mail") {
        client.email = value;
      }
    });

  return client;
}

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
    .replace(/>/g, "&gt;");
}

function buildBudgetMessage(data: BudgetMessageData): string {
  const { discountPercent, items } = data;
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const discountValue = discountPercent ? total * (discountPercent / 100) : 0;
  const totalWithDiscount = total - discountValue;
  const lines = items.map((item, index) => {
    return [
      `<b>${index + 1}. ${escapeHtml(item.description)}</b>`,
      `Qtd: ${formatNumber(item.quantity)}`,
      `Valor unitario: ${formatCurrency(item.unitPrice)}`,
      `Subtotal: <b>${formatCurrency(item.total)}</b>`,
    ].join("\n");
  });

  return [
    "<b>Orcamento</b>",
    "",
    ...lines.join("\n\n").split("\n"),
    "",
    `<b>Total geral: ${formatCurrency(total)}</b>`,
    ...(discountPercent
      ? [
          `Desconto a vista (${formatNumber(discountPercent)}%): <b>${formatCurrency(discountValue)}</b>`,
          `<b>Total a vista: ${formatCurrency(totalWithDiscount)}</b>`,
        ]
      : []),
  ].join("\n");
}

function createBudget(data: BudgetMessageData): Budget {
  const subtotal = data.items.reduce((sum, item) => sum + item.total, 0);
  const discount = data.discountPercent
    ? subtotal * (data.discountPercent / 100)
    : 0;

  return {
    client: {
      name: "Cliente",
    },
    items: data.items,
    totals: {
      subtotal,
      discountPercent: data.discountPercent,
      discount,
      total: subtotal - discount,
    },
    createdAt: new Date(),
  };
}

async function sendPdfWithUploadFeedback(
  chatId: number | string,
  budget: Budget,
): Promise<void> {
  const uploadFeedback = setInterval(() => {
    bot.telegram.sendChatAction(chatId, "upload_document").catch(() => {});
  }, 4000);

  try {
    await bot.telegram.sendChatAction(chatId, "upload_document");
    await sendBudgetPdf({
      bot,
      budget,
      chatId,
    });
  } finally {
    clearInterval(uploadFeedback);
  }
}

function isGreeting(message: string): boolean {
  const normalizedMessage = message
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  return normalizedMessage === "oi" || normalizedMessage === "ola";
}

async function sendStartInstructions(
  reply: (text: string) => Promise<unknown>,
): Promise<unknown> {
  await reply(
    "Olá! Para gerar um orçamento, envie os itens no seguinte formato:",
  );

  return reply(
    [
      "- Cimento | 2 | 45,90",
      "- Liga cal | 8 | 24,90",
      "- Blocos | 1500 | 0,95",
      "",
      "- Desconto 8%",
    ].join("\n"),
  );
}

bot.start((ctx) => {
  return sendStartInstructions((text) => ctx.reply(text));
});

bot.on("text", async (ctx) => {
  if (isGreeting(ctx.message.text)) {
    return sendStartInstructions((text) => ctx.reply(text));
  }

  if (waitingForClientData.has(ctx.chat.id)) {
    const budget = latestBudgets.get(ctx.chat.id);

    if (!budget) {
      waitingForClientData.delete(ctx.chat.id);
      return ctx.reply("Envie um orcamento antes de gerar o PDF.");
    }

    waitingForClientData.delete(ctx.chat.id);

    const budgetWithClient: Budget = {
      ...budget,
      client: parseClientData(ctx.message.text),
    };

    latestBudgets.set(ctx.chat.id, budgetWithClient);

    return sendPdfWithUploadFeedback(ctx.chat.id, budgetWithClient);
  }

  const budget = parseBudgetMessage(ctx.message.text);

  if (budget.items.length === 0) {
    return ctx.reply(
      [
        "Nao consegui identificar itens para calcular.",
        "",
        "Use o formato:",
        "- Produto | Quantidade | Valor unitario",
        "- Desconto 8%",
      ].join("\n"),
    );
  }

  latestBudgets.set(ctx.chat.id, createBudget(budget));

  return ctx.reply(buildBudgetMessage(budget), {
    parse_mode: "HTML",
    ...Markup.inlineKeyboard([
      [Markup.button.callback("Gerar PDF", "generate_budget_pdf")],
      [
        Markup.button.callback(
          "Gerar PDF com dados do cliente",
          "ask_client_data_pdf",
        ),
      ],
    ]),
  });
});

bot.action("generate_budget_pdf", async (ctx) => {
  const budget = latestBudgets.get(ctx.chat?.id ?? "");

  if (!budget || !ctx.chat) {
    await ctx.answerCbQuery("Envie um orcamento antes de gerar o PDF.");
    return;
  }

  await ctx.answerCbQuery("Gerando PDF..."); //Quero que fique assim mostrando em cima que está sendo gerado
  await sendPdfWithUploadFeedback(ctx.chat.id, budget);
});

bot.action("ask_client_data_pdf", async (ctx) => {
  const chatId = ctx.chat?.id;

  if (!chatId || !latestBudgets.has(chatId)) {
    await ctx.answerCbQuery("Envie um orcamento antes de gerar o PDF.");
    return;
  }

  waitingForClientData.add(chatId);
  await ctx.answerCbQuery();
  await ctx.reply("Use esse modelo para enviar os dados:");
  await ctx.reply(
    [
      "Nome cliente: Fulano de tal",
      "Endereco: Tal endereco, 34",
      "Telefone: 14 89798799",
    ].join("\n"),
  );
});

bot.launch();

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
