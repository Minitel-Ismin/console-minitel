import { startFakeAuthentikServer } from '../tests/helpers/fake-authentik.ts';

const port = Number(process.env.MOCK_AUTHENTIK_PORT || 9099);
const token = process.env.AUTHENTIK_TOKEN || 'dev-fake-token';

const instance = await startFakeAuthentikServer({ port, token });
console.log(`[fake-authentik] Démarré sur ${instance.url}`);
console.log(`[fake-authentik] Jeton Bearer : ${instance.token}`);
console.log(
	`[fake-authentik] Lancez la console avec : AUTHENTIK_URL=${instance.url} AUTHENTIK_TOKEN=${instance.token} DEV_FAKE_USER=superadmin npm run dev`
);

const shutdown = async () => {
	await instance.close();
	process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
