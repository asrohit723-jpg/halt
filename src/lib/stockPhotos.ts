// Stand-in photos (free Unsplash images) for spots whose host hasn't uploaded a storefront photo yet.
// They show the kind of place, not the spot itself; a host's own photo always wins.
const U = (id: string) => `https://images.unsplash.com/photo-${id}?w=900&q=70&auto=format&fit=crop`;

const BY_TYPE: Record<string, string[]> = {
  cafe: ['1554118811-1e0d58224f24', '1501339847302-ac426a4a7cbb', '1445116572660-236099ec97a0', '1495474472287-4d71bcdd2085'],
  restaurant: ['1517248135467-4c7edcad34c4', '1414235077428-338989a2e8c0', '1555396273-367ea4eb4db5', '1552566626-52f8b828add9'],
  hotel: ['1590490360182-c33d57733427', '1566073771259-6a8506099945', '1542314831-068cd1dbfeeb', '1551882547-ff40c63fe5fa'],
  shop: ['1441986300917-64674bd600d8', '1604719312566-8912e9227c6a', '1555529669-e69e7aa0ba9a', '1534452203293-494d7ddbf7e0'],
};

/** A steady stand-in photo for a spot: the same spot always gets the same picture. */
export function stockPhoto(id: string, type: string): string {
  const list = BY_TYPE[type] ?? BY_TYPE.cafe;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return U(list[h % list.length]);
}
