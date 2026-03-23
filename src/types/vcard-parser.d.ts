declare module 'vcard-parser' {
  export class VCard {
    parse(vcardString: string): any;
  }
  export function parse(vcardString: string): any;
  export default vCardParser;
  const vCardParser: any;
}
