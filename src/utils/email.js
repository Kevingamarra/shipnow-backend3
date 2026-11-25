import nodemailer from "nodemailer";
import env from "../config/env.config.js";

const transporter = env.MAIL_ENABLED
  ? nodemailer.createTransport({
      host: env.MAIL_HOST,
      port: env.MAIL_PORT,
      secure: env.MAIL_SECURE,
      requireTLS: env.NODE_ENV === "production" && !env.MAIL_SECURE,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: env.MAIL_USER,
        pass: env.MAIL_PASS
      }
    })
  : null;

export const sendTicketEmail = async (
  to,
  event,
  reservationCode
) => {
  if (!transporter) {
    return { sent: false, reason: "MAIL_DISABLED" };
  }

  await transporter.sendMail({
    from: env.MAIL_FROM,
    to,
    subject: "Inscripción confirmada",
    html: `
      <h2>Inscripción confirmada</h2>

      <p>Tu inscripción fue registrada correctamente.</p>

      <p><strong>Evento:</strong> ${event.title}</p>

      <p><strong>Fecha:</strong> ${event.date}</p>

      <p><strong>Lugar:</strong> ${event.location}</p>

      <p><strong>Código de reserva:</strong> ${reservationCode}</p>
    `
  });

  return { sent: true };
};
