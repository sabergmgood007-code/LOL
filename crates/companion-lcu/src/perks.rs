use super::LcuClient;
use companion_model::{AppliedRunePage, Error, Result, RunePageInput};
use reqwest::Method;
use serde::Deserialize;
use serde_json::{Value, json};

const PAGES: &str = "/lol-perks/v1/pages";
static WRITE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Page {
    id: i64,
    #[serde(default)]
    is_editable: bool,
    #[serde(default)]
    is_deletable: bool,
    #[serde(default)]
    current: bool,
    #[serde(flatten)]
    data: RunePageInput,
}
fn validate(p: &RunePageInput) -> Result<()> {
    if p.name.trim().is_empty()
        || p.primary_style_id <= 0
        || p.sub_style_id <= 0
        || !(6..=9).contains(&p.selected_perk_ids.len())
        || p.selected_perk_ids.iter().any(|id| *id <= 0)
    {
        return Err(Error::Parse("符文页名称、主副系或符文 ID 无效".into()));
    }
    Ok(())
}
fn replacement<'a>(pages: &'a [Page], name: &str, capacity: Option<u64>) -> Option<&'a Page> {
    let mut candidates = pages
        .iter()
        .filter(|p| p.is_editable && p.is_deletable && p.id > 0);
    candidates
        .clone()
        .find(|p| p.data.name == name)
        .or_else(|| {
            candidates
                .clone()
                .find(|p| p.data.name.starts_with("Akari · "))
        })
        .or_else(|| {
            let count = capacity?;
            if count == 0 || (pages.iter().filter(|p| p.is_editable).count() as u64) < count {
                return None;
            }
            candidates
                .clone()
                .find(|p| p.current)
                .or_else(|| candidates.next_back())
        })
}
fn payload(page: &RunePageInput, current: bool) -> Value {
    json!({"name":page.name,"primaryStyleId":page.primary_style_id,"subStyleId":page.sub_style_id,"selectedPerkIds":page.selected_perk_ids,"current":current})
}
impl LcuClient {
    pub async fn apply_rune_page(&self, input: &RunePageInput) -> Result<AppliedRunePage> {
        validate(input)?;
        let _guard = WRITE.lock().await;
        let pages: Vec<Page> = self.get_json(PAGES).await?;
        let capacity = self
            .get_json::<Value>("/lol-perks/v1/inventory")
            .await
            .ok()
            .and_then(|v| v["ownedPageCount"].as_u64());
        let old = replacement(&pages, &input.name, capacity);
        if let Some(p) = old {
            self.delete(&format!("{PAGES}/{}", p.id)).await?;
        }
        let body = match self
            .send_with_json(Method::POST, PAGES, &payload(input, true))
            .await
        {
            Ok(body) => body,
            Err(error) => {
                if let Some(p) = old
                    && let Err(restore) = self.post_json(PAGES, &payload(&p.data, p.current)).await
                {
                    return Err(Error::LcuRequest(format!(
                        "创建失败 {error}，恢复原符文页失败 {restore}"
                    )));
                }
                return Err(error);
            }
        };
        let created: Value = serde_json::from_str(&body)?;
        let id = created["id"]
            .as_i64()
            .filter(|id| *id > 0)
            .ok_or_else(|| Error::Parse("新符文页缺少 id".into()))?;
        if created["current"] != true {
            self.put_json("/lol-perks/v1/currentpage", &id).await?;
        }
        Ok(AppliedRunePage {
            id,
            name: input.name.clone(),
            primary_style_id: input.primary_style_id,
            sub_style_id: input.sub_style_id,
            selected_perk_ids: input.selected_perk_ids.clone(),
            replaced_page_id: old.map(|p| p.id),
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn page(id: i64, name: &str) -> Page {
        Page {
            id,
            is_editable: true,
            is_deletable: true,
            current: id == 1,
            data: RunePageInput {
                name: name.into(),
                primary_style_id: 1,
                sub_style_id: 2,
                selected_perk_ids: vec![1; 9],
            },
        }
    }
    #[test]
    fn named_then_managed_then_full_current() {
        let mut pages = [page(1, "keep"), page(2, "Akari · old"), page(3, "target")];
        let choose =
            |pages: &[Page], capacity| replacement(pages, "target", capacity).map(|p| p.id);
        assert_eq!(choose(&pages, None), Some(3));
        pages[2].is_editable = false;
        assert_eq!(choose(&pages, None), Some(2));
        pages[1].data.name = "other".into();
        assert_eq!(choose(&pages, None), None);
        assert_eq!(choose(&pages, Some(3)), None);
        assert_eq!(choose(&pages, Some(2)), Some(1));
        pages[0].is_deletable = false;
        assert_eq!(choose(&pages, Some(2)), Some(2));
    }
    #[test]
    fn invalid_inputs() {
        let mut p = page(1, "x").data;
        for len in 0..=10 {
            p.selected_perk_ids = vec![1; len];
            assert_eq!(validate(&p).is_ok(), (6..=9).contains(&len));
        }
        p.selected_perk_ids = vec![0; 9];
        assert!(validate(&p).is_err());
        p.selected_perk_ids = vec![1; 9];
        p.primary_style_id = 0;
        assert!(validate(&p).is_err());
        p.primary_style_id = 1;
        p.sub_style_id = -1;
        assert!(validate(&p).is_err());
        p.sub_style_id = 2;
        p.name = " ".into();
        assert!(validate(&p).is_err());
    }
}
