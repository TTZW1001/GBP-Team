use std::{
    env,
    error::Error,
    fs::File,
    io::{self, BufReader},
    process::ExitCode,
};
fn execute() -> Result<(), Box<dyn Error>> {
    let job = match env::args_os().nth(1) {
        Some(path) => serde_json::from_reader(BufReader::new(File::open(path)?))?,
        None => serde_json::from_reader(io::stdin().lock())?,
    };
    // CLI cancellation is local to the process; jobs cannot request file access.
    let marker = env::var_os("GBP_CANCEL_FILE").map(std::path::PathBuf::from);
    let mut check_at = std::time::Instant::now();
    let result = gbp_team::run_with_cancel(job, || {
        if let Some(path) = &marker
            && std::time::Instant::now() >= check_at
        {
            check_at = std::time::Instant::now() + std::time::Duration::from_millis(10);
            return path.exists();
        }
        false
    })?;
    serde_json::to_writer(io::stdout().lock(), &result)?;
    Ok(())
}
fn main() -> ExitCode {
    match execute() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
