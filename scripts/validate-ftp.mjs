import { isIPv4 } from 'node:net';

function validHost(host) {
  if (isIPv4(host)) return true;
  const labels = host.split('.');
  return host.length <= 253 && labels.length >= 2 && /[a-z]/i.test(labels.at(-1)) &&
    labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export function validateFtpConfig(env) {
  for (const key of ['FTP_SERVER', 'FTP_USERNAME', 'FTP_PASSWORD', 'FTP_DIR']) {
    const value = env[key];
    if (!value || value !== value.trim() || /[\r\n\0]/.test(value)) {
      throw new Error(`Confira ${key}: valor ausente, espaços externos ou quebra de linha.`);
    }
  }
  if (!validHost(env.FTP_SERVER)) {
    throw new Error('FTP_SERVER deve conter um IPv4 ou nome DNS sem protocolo, porta ou caminho.');
  }
  const dir = env.FTP_DIR;
  if (!dir.endsWith('/') || /[\\:]/.test(dir) || dir.includes('//') || dir.split('/').includes('..')) {
    throw new Error('FTP_DIR deve ser uma pasta terminada em /, sem travessia de diretórios.');
  }
}

if (import.meta.main) {
  try {
    validateFtpConfig(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
