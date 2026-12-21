# Gateway Pix — Receba direto, sem comissão

Gateway de pagamento Pix auto-hospedado, sem intermediário e sem taxa por venda.
Versão brasileira do conceito do vídeo (YouPI-PG era UPI, da Índia — aqui é Pix).

## O que faz

- Gera QR Code Pix válido (padrão do Banco Central, BR Code/EMV) com valor e recebedor.
- Gera o "Pix copia e cola" e o link de pagamento para mandar no WhatsApp do cliente.
- O cliente paga no aplicativo do banco (qualquer banco) e manda o comprovante no WhatsApp.
- O vendedor marca como recebido. Sem comissão: o Pix não cobra de quem recebe (pessoa física) e o gateway não cobra nada.
- Recebedor configurável (nome, chave Pix, cidade, WhatsApp). Padrão: Pedro Lucas, chave (21) 98125-2022.
- Produtos prontos: Pack 15 posts R$ 50, Cardápio digital R$ 40, Cardápio refeito R$ 30, Site R$ 100, Perfil no Google R$ 40, Agente de IA (valor livre).

## O que é real e o que não é

- **Real:** QR Code Pix válido, dinheiro direto na conta do recebedor, sem comissão, link de pagamento.
- **Não é automático:** não lê SMS nem notificações do banco. A confirmação é pelo comprovante no WhatsApp ou marcação manual. Nenhum site confirma Pix sozinho sem acesso à conta do banco.
- **Não tem OTP por WhatsApp:** a validação por código do vídeo original precisa de um robô conectado ao WhatsApp do vendedor. Não está nesta versão.

## Arquivos

- `index.html` — página (vendedor + pagador, mobile-first)
- `app.js` — lógica da página (tudo local, localStorage)
- `pix.js` — geração e validação do payload Pix (BR Code/EMV + CRC16)
- `qrcode.min.js` — biblioteca qrcode-generator 1.4.4 (vendada, sem CDN)

## Teste

`pix.js` é puro (sem DOM) e testável no Node: geração do payload, CRC16 (vetor conhecido `123456789` → `29B1`), decodificação de um payload real, e o fluxo completo vendedor → link → comprador.
