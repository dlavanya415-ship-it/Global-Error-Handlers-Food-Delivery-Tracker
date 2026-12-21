package com.delivery.tracker.controller;

import com.delivery.tracker.config.CorrelationIdFilter;
import com.delivery.tracker.model.CreateDeliveryRequest;
import com.delivery.tracker.model.DeliveryFilterRequest;
import com.delivery.tracker.model.DeliveryRecord;
import com.delivery.tracker.model.DeliveryStatus;
import com.delivery.tracker.model.DeliverySummaryResponse;
import com.delivery.tracker.model.PageResponse;
import com.delivery.tracker.service.DeliveryService;
import com.delivery.tracker.service.InputValidationService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;

@RestController
@RequestMapping("/api/v1/deliveries")
public class DeliveryController {

    public record StatusUpdatePayload(@NotNull(message = "status is required") DeliveryStatus status) {}

    private final DeliveryService deliveryService;
    private final InputValidationService validationService;

    public DeliveryController(DeliveryService deliveryService, InputValidationService validationService) {
        this.deliveryService = deliveryService;
        this.validationService = validationService;
    }

    @GetMapping
    public PageResponse<DeliveryRecord> list(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String city,
            @RequestParam(required = false) BigDecimal minAmount,
            @RequestParam(required = false) BigDecimal maxAmount,
            @RequestParam(required = false) Integer minEtaMinutes,
            @RequestParam(required = false) Integer maxEtaMinutes,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size,
            @RequestParam(required = false) String sortBy,
            @RequestParam(required = false) String sortDir,
            @RequestParam(defaultValue = "false") boolean strictBounds,
            HttpServletRequest request) {
        DeliveryFilterRequest filter = validationService.validateAndBuildFilter(
                q, status, city, minAmount, maxAmount, minEtaMinutes, maxEtaMinutes,
                page, size, sortBy, sortDir, strictBounds);
        return deliveryService.findPage(filter, correlationId(request));
    }

    @GetMapping("/summary")
    public DeliverySummaryResponse summary(HttpServletRequest request) {
        return deliveryService.summarize(correlationId(request));
    }

    @GetMapping("/{id}")
    public DeliveryRecord getOne(@PathVariable String id) {
        return deliveryService.findById(id);
    }

    @PostMapping
    public ResponseEntity<DeliveryRecord> create(@Valid @RequestBody CreateDeliveryRequest body) {
        DeliveryRecord created = deliveryService.create(body);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/{id}/status")
    public DeliveryRecord updateStatus(
            @PathVariable String id,
            @Valid @RequestBody StatusUpdatePayload payload) {
        return deliveryService.transitionStatus(id, payload.status());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        deliveryService.remove(id);
        return ResponseEntity.noContent().build();
    }

    private static String correlationId(HttpServletRequest request) {
        Object attr = request.getAttribute(CorrelationIdFilter.REQUEST_ATTR_CORRELATION_ID);
        return attr instanceof String s ? s : "req-unknown";
    }
}
