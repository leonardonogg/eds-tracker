package com.edstracker.account;

import java.util.List;

import com.edstracker.account.AccountBalanceService.SnapshotUpsertResult;
import com.edstracker.account.dto.AccountBalanceResponse;
import com.edstracker.account.dto.BalanceSnapshotResponse;
import com.edstracker.account.dto.CreateBalanceSnapshotRequest;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/accounts/{id}")
@Tag(name = "Account Balances", description = "Manage account balance snapshots and reconciliation")
public class AccountBalanceController {

	private final AccountBalanceService accountBalanceService;

	public AccountBalanceController(AccountBalanceService accountBalanceService) {
		this.accountBalanceService = accountBalanceService;
	}

	@GetMapping("/balance-snapshots")
	public List<BalanceSnapshotResponse> listSnapshots(@PathVariable Long id) {
		return accountBalanceService.listSnapshots(id);
	}

	@PostMapping("/balance-snapshots")
	public ResponseEntity<BalanceSnapshotResponse> upsertManualSnapshot(
			@PathVariable Long id,
			@Valid @RequestBody CreateBalanceSnapshotRequest request
	) {
		SnapshotUpsertResult result = accountBalanceService.upsertManualSnapshot(id, request);
		HttpStatus status = result.created() ? HttpStatus.CREATED : HttpStatus.OK;
		return ResponseEntity.status(status).body(result.snapshot());
	}

	@DeleteMapping("/balance-snapshots/{snapshotId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteSnapshot(@PathVariable Long id, @PathVariable Long snapshotId) {
		accountBalanceService.deleteSnapshot(id, snapshotId);
	}

	@GetMapping("/balance")
	public AccountBalanceResponse getBalance(@PathVariable Long id) {
		return accountBalanceService.getBalance(id);
	}

}
