/**
 * The Urbit @p syllables, copied from the toolbox's patp implementation
 * (node_modules/@bsv/expo-wallet-toolbox/core/pay/patp.ts, PREFIX_TABLE and SUFFIX_TABLE, itself
 * ++po in hoon.hoon). The toolbox keeps them private, so they are repeated here to tell whether a
 * name has the shape of a generated one. Keep them in step with that file.
 */
const PREFIX_TABLE =
  'dozmarbinwansamlitsighidfidlissogdirwacsabwissib' +
  'rigsoldopmodfoglidhopdardorlorhodfolrintogsilmir' +
  'holpaslacrovlivdalsatlibtabhanticpidtorbolfosdot' +
  'losdilforpilramtirwintadbicdifrocwidbisdasmidlop' +
  'rilnardapmolsanlocnovsitnidtipsicropwitnatpanmin' +
  'ritpodmottamtolsavposnapnopsomfinfonbanmorworsip' +
  'ronnorbotwicsocwatdolmagpicdavbidbaltimtasmallig' +
  'sivtagpadsaldivdactansidfabtarmonranniswolmispal' +
  'lasdismaprabtobrollatlonnodnavfignomnibpagsopral' +
  'bilhaddocridmocpacravripfaltodtiltinhapmicfanpat' +
  'taclabmogsimsonpinlomrictapfirhasbosbatpochactid' +
  'havsaplindibhosdabbitbarracparloddosbortochilmac' +
  'tomdigfilfasmithobharmighinradmashalraglagfadtop' +
  'mophabnilnosmilfopfamdatnoldinhatnacrisfotribhoc' +
  'nimlarfitwalrapsarnalmoslandondanladdovrivbacpol' +
  'laptalpitnambonrostonfodponsovnocsorlavmatmipfip'

const SUFFIX_TABLE =
  'zodnecbudwessevpersutletfulpensytdurwepserwylsun' +
  'rypsyxdyrnuphebpeglupdepdysputlughecryttyvsydnex' +
  'lunmeplutseppesdelsulpedtemledtulmetwenbynhexfeb' +
  'pyldulhetmevruttylwydtepbesdexsefwycburderneppur' +
  'rysrebdennutsubpetrulsynregtydsupsemwynrecmegnet' +
  'secmulnymtevwebsummutnyxrextebfushepbenmuswyxsym' +
  'selrucdecwexsyrwetdylmynmesdetbetbeltuxtugmyrpel' +
  'syptermebsetdutdegtexsurfeltudnuxruxrenwytnubmed' +
  'lytdusnebrumtynseglyxpunresredfunrevrefmectedrus' +
  'bexlebduxrynnumpyxrygryxfeptyrtustyclegnemfermer' +
  'tenlusnussyltecmexpubrymtucfyllepdebbermughuttun' +
  'bylsudpemdevlurdefbusbeprunmelpexdytbyttyplevmyl' +
  'wedducfurfexnulluclennerlexrupnedlecrydlydfenwel' +
  'nydhusrelrudneshesfetdesretdunlernyrsebhulryllud' +
  'remlysfynwerrycsugnysnyllyndyndemluxfedsedbecmun' +
  'lyrtesmudnytbyrsenwegfyrmurtelreptegpecnelnevfes'

export const PATP_PREFIXES: ReadonlySet<string> = new Set(PREFIX_TABLE.match(/.{3}/g) as string[])
export const PATP_SUFFIXES: ReadonlySet<string> = new Set(SUFFIX_TABLE.match(/.{3}/g) as string[])

/**
 * Whether lower-case letters with nothing between them read as two @p words: prefix, suffix,
 * prefix, suffix ("haczodsitlet" from "Haczod Sitlet"). Pass a name already folded by lookAlikeKey.
 */
export function isPatpPair(folded: string): boolean {
  if (!/^[a-z]{12}$/.test(folded)) return false
  const s = (i: number) => folded.slice(i * 3, i * 3 + 3)
  return PATP_PREFIXES.has(s(0)) && PATP_SUFFIXES.has(s(1)) && PATP_PREFIXES.has(s(2)) && PATP_SUFFIXES.has(s(3))
}
