export default async function () {
  await globalThis.__PG_TEST__?.stop();
}
