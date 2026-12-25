// WalletQrDialog (.astro component): the camera window that reads a wallet's QR code (EN · ES · FR).
// Do NOT translate: Lightning, Sui, QR.

import type { Lang } from '@/lib/i18n/locale';
import type { WalletQrProblem } from '@/lib/walletQr';
import type { CameraProblem } from '@/lib/qrCamera';

export interface WalletQrDialogLocale {
	title: string;
	hint: string;
	/** The window's own privacy line: where the picture goes. */
	privacy: string;
	upload: string;
	cancel: string;
	/** A code was read, and it is not a wallet address the Vault can add. */
	code: Record<WalletQrProblem, string>;
	camera: Record<CameraProblem, string>;
	/** An uploaded picture with no QR code in it, or one that can't be opened. */
	noCode: string;
}

const en: WalletQrDialogLocale = {
	title: 'Scan a wallet QR code',
	hint: "Open Receive in your wallet and point the camera at its QR code.",
	privacy: 'The code is read on your device. No picture is saved or sent.',
	upload: 'Upload a picture',
	cancel: 'Cancel',
	code: {
		secret: 'Stop: this looks like a recovery phrase or a private key, not an address. We did not save or send it. Never scan or type it into a website, and never share it. Look for Receive in your wallet instead.',
		'maybe-secret': "This could be a Sui address or a private key, and they look the same, so we did not fill it in. If you're sure it's your Sui address, copy it from Receive in your wallet and paste it.",
		lightning: 'This is a Lightning invoice, not a wallet address. Choose Bitcoin, not Lightning, under Receive in your wallet.',
		website: 'This code opens a website. It is not a wallet address.',
		unsupported: "This isn't a wallet address Almstins can add. Try the QR code under Receive in your wallet.",
	},
	camera: {
		unavailable: "This browser can't open the camera. Upload a picture of the QR code instead.",
		denied: 'The camera is blocked. Allow it in your browser settings, or upload a picture of the QR code.',
		'not-found': 'No camera found. Upload a picture of the QR code instead.',
		failed: "The camera didn't open. Another app may be using it. You can upload a picture of the QR code instead.",
	},
	noCode: "We couldn't read a QR code in that picture. Try a sharper one with the whole code in it.",
};

const es: WalletQrDialogLocale = {
	title: 'Escanear el código QR de una wallet',
	hint: 'Abre Recibir en tu wallet y apunta la cámara a su código QR.',
	privacy: 'El código se lee en tu dispositivo. No se guarda ni se envía ninguna imagen.',
	upload: 'Subir una imagen',
	cancel: 'Cancelar',
	code: {
		secret: 'Detente: esto parece una frase de recuperación o una clave privada, no una dirección. No la guardamos ni la enviamos. Nunca la escanees ni la escribas en un sitio web, y nunca la compartas. Busca Recibir en tu wallet.',
		'maybe-secret': 'Esto puede ser una dirección de Sui o una clave privada, y las dos se ven igual, así que no la pusimos en el campo. Si tienes la seguridad de que es tu dirección de Sui, cópiala desde Recibir en tu wallet y pégala.',
		lightning: 'Esto es una factura Lightning, no una dirección de wallet. En Recibir, elige Bitcoin en lugar de Lightning.',
		website: 'Este código abre un sitio web. No es una dirección de wallet.',
		unsupported: 'Esta no es una dirección de wallet que Almstins pueda agregar. Prueba con el código QR de Recibir en tu wallet.',
	},
	camera: {
		unavailable: 'Este navegador no puede abrir la cámara. Sube una imagen del código QR.',
		denied: 'La cámara está bloqueada. Permítela en los ajustes de tu navegador o sube una imagen del código QR.',
		'not-found': 'No se encontró ninguna cámara. Sube una imagen del código QR.',
		failed: 'La cámara no se abrió. Puede que otra aplicación la esté usando. También puedes subir una imagen del código QR.',
	},
	noCode: 'No pudimos leer un código QR en esa imagen. Prueba con una más nítida que muestre el código completo.',
};

const fr: WalletQrDialogLocale = {
	title: "Scanner le code QR d'un wallet",
	hint: 'Ouvrez Recevoir dans votre wallet et pointez la caméra vers son code QR.',
	privacy: "Le code est lu sur votre appareil. Aucune image n'est enregistrée ni envoyée.",
	upload: 'Importer une image',
	cancel: 'Annuler',
	code: {
		secret: "Arrêtez : ceci ressemble à une phrase de récupération ou à une clé privée, pas à une adresse. Nous ne l'avons ni enregistrée ni envoyée. Ne la scannez et ne la saisissez jamais sur un site web, et ne la partagez jamais. Cherchez plutôt Recevoir dans votre wallet.",
		'maybe-secret': "Ceci peut être une adresse Sui ou une clé privée, et les deux se ressemblent, donc nous ne l'avons pas mise dans le champ. Si vous avez la certitude que c'est votre adresse Sui, copiez-la depuis Recevoir dans votre wallet et collez-la.",
		lightning: "Ceci est une facture Lightning, pas une adresse de wallet. Dans Recevoir, choisissez Bitcoin et non Lightning.",
		website: "Ce code ouvre un site web. Ce n'est pas une adresse de wallet.",
		unsupported: "Ce n'est pas une adresse de wallet qu'Almstins peut ajouter. Essayez le code QR affiché sous Recevoir dans votre wallet.",
	},
	camera: {
		unavailable: "Ce navigateur ne peut pas ouvrir la caméra. Importez une image du code QR.",
		denied: 'La caméra est bloquée. Autorisez-la dans les réglages de votre navigateur ou importez une image du code QR.',
		'not-found': 'Aucune caméra trouvée. Importez une image du code QR.',
		failed: "La caméra ne s'est pas ouverte. Une autre application l'utilise peut-être. Vous pouvez aussi importer une image du code QR.",
	},
	noCode: "Nous n'avons pas pu lire de code QR dans cette image. Essayez une image plus nette qui montre le code en entier.",
};

const MAP: Record<Lang, WalletQrDialogLocale> = { en, es, fr };

export function getWalletQrDialog(lang: Lang): WalletQrDialogLocale {
	return MAP[lang] ?? en;
}
