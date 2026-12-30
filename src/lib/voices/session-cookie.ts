// Whether the browser holds a site's session, told without a request. A long cookie is split into numbered parts
export async function hasSessionCookie({ url, name }: { url: string; name: string }) {
  const cookies = await Promise.all(
    [name, `${name}.0`].map(cookieName =>
      browser.cookies.get({
        url,
        name: cookieName
      })
    )
  );
  return cookies.some(cookie => cookie !== null && cookie !== undefined);
}
